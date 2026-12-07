# mottai/ml/generate_data.py
import pandas as pd
import numpy as np

np.random.seed(42)
dates = pd.date_range(end="2026-11-30", periods=365)
data = []

items = [
    {"id": 101, "name": "自家製カレーパン", "base_baked": 50, "rain_sensitive": True, "cold_boost": True},
    {"id": 102, "name": "ミックスサンドイッチ", "base_baked": 30, "rain_sensitive": True, "cold_boost": False},
    {"id": 103, "name": "食パン", "base_baked": 40, "rain_sensitive": False, "cold_boost": False},
]

prev_temp = 18.0 # 前日の初期気温

for date in dates:
    day_of_week = date.weekday()
    is_weekend = 1 if day_of_week in [5, 6] else 0
    
    temp_max = round(np.random.normal(loc=18, scale=6), 1)
    temp_diff = round(temp_max - prev_temp, 1) # 前日との気温差
    prev_temp = temp_max
    
    is_rainy = np.random.choice([0, 1], p=[0.7, 0.3])
    
    for item in items:
        baked = int(item["base_baked"] * 1.3) if is_weekend else item["base_baked"]
        sold = baked * np.random.uniform(0.85, 0.98)
        
        # 雨天時の売上ダウン
        if is_rainy and item["rain_sensitive"]:
            sold *= np.random.uniform(0.6, 0.75)
            
        # 前日より3℃以上寒くなると温かいカレーパンがよく売れる
        if temp_diff <= -3.0 and item["cold_boost"]:
            sold *= 1.15
            
        sold = int(min(sold, baked))
        unsold = baked - sold
        
        data.append({
            "date": date.strftime("%Y-%m-%d"),
            "item_id": item["id"],
            "item_name": item["name"],
            "day_of_week": day_of_week,
            "is_weekend": is_weekend,
            "temp_max": temp_max,
            "temp_diff": temp_diff,
            "is_rainy": is_rainy,
            "baked_count": baked,
            "sold_count": sold,
            "unsold_count": unsold
        })

df = pd.DataFrame(data)
df.to_csv("bakery_sales_dummy.csv", index=False, encoding="utf-8-sig")
print("改良版データ生成完了！")