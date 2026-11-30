# mottai/backend/main.py　ああああ
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import requests
from datetime import datetime
from predictor import BreadPredictor

app = FastAPI(title="MOTTAI API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

predictor = BreadPredictor("model.pkl")
LATITUDE = 34.178
LONGITUDE = 131.473

# C君からPOSTで送られてくるデータの型定義
class PredictRequest(BaseModel):
    item_id: int
    baked_count: int

# 気象データとAI計算を共通化するヘルパー関数
def get_weather_and_predict(item_id: int, baked_count: int):
    # past_days=1 を指定して「昨日」と「今日」のデータを両方取得する
    url = "https://api.open-meteo.com/v1/forecast"
    params = {
        "latitude": LATITUDE,
        "longitude": LONGITUDE,
        "daily": ["temperature_2m_max", "precipitation_sum"],
        "past_days": 1,
        "timezone": "Asia/Tokyo"
    }
    res = requests.get(url, params=params).json()
    
    # index 0 が昨日、index 1 が今日
    yesterday_temp = res["daily"]["temperature_2m_max"][0]
    today_temp = res["daily"]["temperature_2m_max"][1]
    today_rain = res["daily"]["precipitation_sum"][1]
    
    temp_diff = round(today_temp - yesterday_temp, 1)
    is_rainy = 1 if today_rain > 1.0 else 0

    now = datetime.now()
    day_of_week = now.weekday()
    is_weekend = 1 if day_of_week in [5, 6] else 0

    unsold_pred = predictor.predict_unsold(
        item_id=item_id,
        day_of_week=day_of_week,
        is_weekend=is_weekend,
        temp_max=today_temp,
        temp_diff=temp_diff,
        is_rainy=is_rainy,
        baked_count=baked_count
    )

    unsold_rate = unsold_pred / baked_count if baked_count > 0 else 0
    risk_level = "HIGH" if unsold_rate >= 0.3 else ("MEDIUM" if unsold_rate >= 0.15 else "LOW")

    # 商品特性に応じた割引ルール（102:サンドイッチは足が早いので強めに割引）
    if item_id == 102 and unsold_rate >= 0.25:
        discount_rate, target_time = 40, "14:30"
    elif unsold_rate >= 0.3:
        discount_rate, target_time = 30, "15:00"
    elif unsold_rate >= 0.15:
        discount_rate, target_time = 20, "16:30"
    else:
        discount_rate, target_time = 0, "-"

    return {
        "weather": {"temp_max": today_temp, "temp_diff": temp_diff, "precipitation": today_rain, "is_rainy": is_rainy},
        "predicted_unsold": unsold_pred,
        "risk_level": risk_level,
        "discount_rate": discount_rate,
        "target_time": target_time
    }

@app.get("/api/dashboard")
def get_dashboard():
    items = [
        {"item_id": 101, "item_name": "自家製カレーパン", "baked_count": 50, "price": 240},
        {"item_id": 102, "item_name": "ミックスサンドイッチ", "baked_count": 30, "price": 380},
        {"item_id": 103, "item_name": "食パン", "baked_count": 40, "price": 320},
    ]
    
    alerts = []
    weather_info = {}
    for item in items:
        result = get_weather_and_predict(item["item_id"], item["baked_count"])
        weather_info = result["weather"]
        alerts.append({
            "item_id": item["item_id"],
            "item_name": item["item_name"],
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
            "summary": "雨天警戒" if weather_info.get("is_rainy") else "通常天候",
            "temp_max": weather_info.get("temp_max"),
            "temp_diff": weather_info.get("temp_diff"),
            "precipitation": weather_info.get("precipitation")
        },
        "alerts": alerts
    }

# 新機能：C君から仕込み数の変更を受け取って再計算するAPI
@app.post("/api/predict")
def recalculate_predict(req: PredictRequest):
    result = get_weather_and_predict(req.item_id, req.baked_count)
    return {
        "predicted_unsold": result["predicted_unsold"],
        "risk_level": result["risk_level"],
        "discount_rate": result["discount_rate"],
        "target_time": result["target_time"]
    }