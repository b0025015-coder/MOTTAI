# mottai/backend/main.py
import os
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional
import requests
from datetime import datetime
from supabase import create_client, Client
from predictor import BreadPredictor

app = FastAPI(title="MOTTAI API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Supabase接続設定（Renderの環境変数から読み込み）
SUPABASE_URL = os.environ.get("SUPABASE_URL", "")
SUPABASE_KEY = os.environ.get("SUPABASE_KEY", "")
supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)

predictor = BreadPredictor("model.pkl")
LATITUDE = 34.178
LONGITUDE = 131.473

class PredictRequest(BaseModel):
    item_id: int
    baked_count: int
    category: Optional[str] = None

class CreateItemRequest(BaseModel):
    item_name: str
    category: str
    price: int
    baked_count: int

CATEGORY_TO_AI_ID = {
    "savory": 101,
    "sandwich": 102,
    "plain": 103,
}

def fetch_weather():
    url = "https://api.open-meteo.com/v1/forecast"
    params = {
        "latitude": LATITUDE,
        "longitude": LONGITUDE,
        "daily": ["temperature_2m_max", "precipitation_sum"],
        "past_days": 1,
        "timezone": "Asia/Tokyo"
    }
    res = requests.get(url, params=params).json()
    yesterday_temp = res["daily"]["temperature_2m_max"][0]
    today_temp = res["daily"]["temperature_2m_max"][1]
    today_rain = res["daily"]["precipitation_sum"][1]
    temp_diff = round(today_temp - yesterday_temp, 1)
    is_rainy = 1 if today_rain > 1.0 else 0
    return {
        "temp_max": today_temp,
        "temp_diff": temp_diff,
        "precipitation": today_rain,
        "is_rainy": is_rainy
    }

def predict_with_weather(item_id: int, baked_count: int, category: Optional[str], weather: dict):
    now = datetime.now()
    day_of_week = now.weekday()
    is_weekend = 1 if day_of_week in [5, 6] else 0

    if category in CATEGORY_TO_AI_ID:
        ai_item_id = CATEGORY_TO_AI_ID[category]
    elif item_id in [101, 102, 103]:
        ai_item_id = item_id
    else:
        ai_item_id = 103

    unsold_pred = predictor.predict_unsold(
        item_id=ai_item_id,
        day_of_week=day_of_week,
        is_weekend=is_weekend,
        temp_max=weather["temp_max"],
        temp_diff=weather["temp_diff"],
        is_rainy=weather["is_rainy"],
        baked_count=baked_count
    )
    unsold_pred = min(baked_count, max(0, unsold_pred))

    unsold_rate = unsold_pred / baked_count if baked_count > 0 else 0
    risk_level = "HIGH" if unsold_rate >= 0.3 else ("MEDIUM" if unsold_rate >= 0.15 else "LOW")

    if ai_item_id == 102 and unsold_rate >= 0.25:
        discount_rate, target_time = 40, "14:30"
    elif unsold_rate >= 0.3:
        discount_rate, target_time = 30, "15:00"
    elif unsold_rate >= 0.15:
        discount_rate, target_time = 20, "16:30"
    else:
        discount_rate, target_time = 0, "-"

    return {
        "predicted_unsold": unsold_pred,
        "risk_level": risk_level,
        "discount_rate": discount_rate,
        "target_time": target_time
    }

# 1. ダッシュボード取得（Supabaseから全商品を取得してAI予測）
@app.get("/api/dashboard")
def get_dashboard():
    weather_info = fetch_weather()
    # 新しく追加した商品が上に来るようitem_idの降順で取得
    db_res = supabase.table("bread_items").select("*").order("item_id", desc=True).execute()
    items = db_res.data or []

    alerts = []
    for item in items:
        result = predict_with_weather(item["item_id"], item["baked_count"], item.get("category"), weather_info)
        alerts.append({
            "item_id": item["item_id"],
            "item_name": item["item_name"],
            "category": item.get("category", "plain"),
            "price": item["price"],
            "baked_count": item["baked_count"],
            "predicted_unsold": result["predicted_unsold"],
            "risk_level": result["risk_level"],
            "action": {
                "discount_rate": result["discount_rate"],
                "target_time": result["target_time"],
                "reason": f"降水量{weather_info['precipitation']}mm / 前日比{weather_info['temp_diff']}℃"
            }
        })

    return {
        "store_name": "焼きたてパン 陽だまり",
        "weather": {
            "summary": "雨天警戒" if weather_info["is_rainy"] else "通常天候",
            "temp_max": weather_info["temp_max"],
            "temp_diff": weather_info["temp_diff"],
            "precipitation": weather_info["precipitation"]
        },
        "alerts": alerts
    }

# 2. 焼成数の変更をDBに保存して再計算
@app.post("/api/predict")
def recalculate_predict(req: PredictRequest):
    # DBの焼成数を更新保存する
    supabase.table("bread_items").update({"baked_count": req.baked_count}).eq("item_id", req.item_id).execute()

    weather_info = fetch_weather()
    result = predict_with_weather(req.item_id, req.baked_count, req.category, weather_info)
    return result

# 3. 新しい商品をDBに追加保存してAI予測を返す
@app.post("/api/items")
def create_item(req: CreateItemRequest):
    insert_res = supabase.table("bread_items").insert({
        "item_name": req.item_name,
        "category": req.category,
        "price": req.price,
        "baked_count": req.baked_count
    }).execute()

    if not insert_res.data:
        raise HTTPException(status_code=500, detail="DBへの保存に失敗しました")

    saved_item = insert_res.data[0]
    weather_info = fetch_weather()
    result = predict_with_weather(saved_item["item_id"], saved_item["baked_count"], saved_item["category"], weather_info)

    return {
        "item_id": saved_item["item_id"],
        "item_name": saved_item["item_name"],
        "category": saved_item["category"],
        "price": saved_item["price"],
        "baked_count": saved_item["baked_count"],
        "predicted_unsold": result["predicted_unsold"],
        "risk_level": result["risk_level"],
        "action": {
            "discount_rate": result["discount_rate"],
            "target_time": result["target_time"],
            "reason": f"降水量{weather_info['precipitation']}mm / 前日比{weather_info['temp_diff']}℃"
        }
    }

# 4. 指定された商品をDBから削除する
@app.delete("/api/items/{item_id}")
def delete_item(item_id: int):
    supabase.table("bread_items").delete().eq("item_id", item_id).execute()
    return {"status": "deleted", "item_id": item_id}
