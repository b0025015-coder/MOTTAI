# mottai/backend/main.py
import os
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional, List
import requests
import pandas as pd
import numpy as np
import lightgbm as lgb
import joblib
from datetime import datetime, date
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

class RecordItem(BaseModel):
    item_id: int
    item_name: str
    category: str
    baked_count: int
    actual_unsold: int

class BulkRecordRequest(BaseModel):
    records: List[RecordItem]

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

def run_retrain_from_db() -> int:
    """Supabaseのsales_historyから実績を取得してAIモデルを再学習する共通関数"""
    global predictor
    try:
        hist_res = supabase.table("sales_history").select("*").execute()
        records = hist_res.data or []
    except Exception as e:
        print(f"履歴取得スキップ: {e}")
        return 0

    if len(records) == 0:
        return 0

    np.random.seed(42)
    base_rows = []
    for _ in range(300):
        cat_id = np.random.choice([101, 102, 103])
        dow = np.random.randint(0, 7)
        wknd = 1 if dow in [5, 6] else 0
        t_max = round(np.random.uniform(5.0, 32.0), 1)
        t_diff = round(np.random.uniform(-6.0, 6.0), 1)
        rainy = np.random.choice([0, 1], p=[0.75, 0.25])
        baked = np.random.randint(5, 100)

        base_demand = 35 if cat_id == 101 else (25 if cat_id == 102 else 32)
        if wknd:
            base_demand += 8
        if rainy and cat_id == 102:
            base_demand -= 10
        if t_diff <= -3.0 and cat_id == 101:
            base_demand += 6

        unsold = max(0, min(baked, int(round(baked - base_demand + np.random.normal(0, 2)))))
        base_rows.append([cat_id, dow, wknd, t_max, t_diff, rainy, baked, unsold])

    real_rows = []
    for r in records:
        ai_cat_id = CATEGORY_TO_AI_ID.get(r["category"], 103)
        row = [
            ai_cat_id,
            r["day_of_week"],
            r["is_weekend"],
            r["temp_max"],
            r["temp_diff"],
            r["is_rainy"],
            r["baked_count"],
            r["actual_unsold"]
        ]
        for _ in range(10):
            real_rows.append(row)

    columns = ["item_id", "day_of_week", "is_weekend", "temp_max", "temp_diff", "is_rainy", "baked_count", "unsold_count"]
    df = pd.DataFrame(base_rows + real_rows, columns=columns)

    X = df[["item_id", "day_of_week", "is_weekend", "temp_max", "temp_diff", "is_rainy", "baked_count"]]
    y = df["unsold_count"]

    new_model = lgb.LGBMRegressor(n_estimators=100, learning_rate=0.05, random_state=42, verbose=-1)
    new_model.fit(X, y)

    joblib.dump(new_model, "model.pkl")
    predictor = BreadPredictor("model.pkl")
    print(f"AIモデルを再学習しました（使用実績: {len(records)}件）")
    return len(records)

@app.on_event("startup")
def startup_retrain():
    run_retrain_from_db()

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

@app.get("/api/dashboard")
def get_dashboard():
    weather_info = fetch_weather()
    db_res = supabase.table("bread_items").select("*").order("item_id", desc=True).execute()
    items = db_res.data or []

    hist_res = supabase.table("sales_history").select("*").order("id", desc=True).limit(10).execute()
    history_list = hist_res.data or []

    # 今日の日付ですでに記録があるか判定する
    today_str = str(date.today())
    today_check = supabase.table("sales_history").select("id").eq("recorded_date", today_str).limit(1).execute()
    is_recorded_today = len(today_check.data or []) > 0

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
        "today_date": today_str,
        "is_recorded_today": is_recorded_today,
        "recent_history": history_list,
        "weather": {
            "summary": "雨天警戒" if weather_info["is_rainy"] else "通常天候",
            "temp_max": weather_info["temp_max"],
            "temp_diff": weather_info["temp_diff"],
            "precipitation": weather_info["precipitation"]
        },
        "alerts": alerts
    }

@app.post("/api/predict")
def recalculate_predict(req: PredictRequest):
    supabase.table("bread_items").update({"baked_count": req.baked_count}).eq("item_id", req.item_id).execute()
    weather_info = fetch_weather()
    return predict_with_weather(req.item_id, req.baked_count, req.category, weather_info)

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

@app.delete("/api/items/{item_id}")
def delete_item(item_id: int):
    supabase.table("bread_items").delete().eq("item_id", item_id).execute()
    return {"status": "deleted", "item_id": item_id}

# 全商品の実測売れ残り数を一括保存し、その場でAI再学習まで自動実行する（同日重複はブロック）
@app.post("/api/records/bulk")
def record_bulk_actuals(req: BulkRecordRequest):
    if not req.records:
        raise HTTPException(status_code=400, detail="記録する商品がありません")

    today_str = str(date.today())

    # すでに本日分が記録済みかチェック
    existing = supabase.table("sales_history").select("id").eq("recorded_date", today_str).limit(1).execute()
    if existing.data and len(existing.data) > 0:
        raise HTTPException(status_code=400, detail=f"本日（{today_str}）の実績はすでに記録済みです。1日に2回保存することはできません。")

    weather_info = fetch_weather()
    now = datetime.now()
    day_of_week = now.weekday()
    is_weekend = 1 if day_of_week in [5, 6] else 0

    rows_to_insert = []
    for item in req.records:
        rows_to_insert.append({
            "recorded_date": today_str,
            "item_id": item.item_id,
            "item_name": item.item_name,
            "category": item.category,
            "day_of_week": day_of_week,
            "is_weekend": is_weekend,
            "temp_max": weather_info["temp_max"],
            "temp_diff": weather_info["temp_diff"],
            "is_rainy": weather_info["is_rainy"],
            "baked_count": item.baked_count,
            "actual_unsold": item.actual_unsold
        })

    res = supabase.table("sales_history").insert(rows_to_insert).execute()
    if not res.data:
        raise HTTPException(status_code=500, detail="実績の一括保存に失敗しました")

    run_retrain_from_db()

    return {
        "status": "recorded_and_retrained",
        "saved_count": len(rows_to_insert),
        "message": f"本日分（{len(rows_to_insert)}品）の実績をすべて記録し、AIの学習まで完了しました！"
    }