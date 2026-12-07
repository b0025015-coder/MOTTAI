# mottai/ml/generate_data.py
import pandas as pd
import numpy as np

np.random.seed(42)
# AIが2個〜120個の全パターンをしっかり学習できるよう3年分（1095日）のデータを生成
dates = pd.date_range(end="2026-11-30", periods=1095)
data = []

items = [
    {"id": 101, "name": "自家製カレーパン", "base_demand": 45, "rain_sensitive": True, "cold_boost": True},
    {"id": 102, "name": "ミックスサンドイッチ", "base_demand": 26, "rain_sensitive": True, "cold_boost": False},
    {"id": 103, "name": "食パン", "base_demand": 35, "rain_sensitive": False, "cold_boost": False},
]

prev_temp = 18.0

for date in dates:
    day_of_week = date.weekday()
    is_weekend = 1 if day_of_week in [5, 6] else 0
    
    temp_max = round(np.random.normal(loc=18, scale=6), 1)
    temp_diff = round(temp_max - prev_temp, 1)
    prev_temp = temp_max
    
    is_rainy = np.random.choice([0, 1], p=[0.7, 0.3])
    
    for item in items:
        # 1. まず「その日の天気・曜日における本当の需要（買いたい客数）」を計算
        demand = float(item["base_demand"])
        if is_weekend:
            demand *= 1.3  # 週末は需要30%増
        if is_rainy and item["rain_sensitive"]:
            demand *= np.random.uniform(0.55, 0.70)  # 雨の日は客足が落ちる
        if temp_diff <= -3.0 and item["cold_boost"]:
            demand *= 1.15  # 急に寒くなるとカレーパンの需要増
            
        # 日ごとの自然な客数のブレ（±10%）を加える
        true_demand = int(round(demand * np.random.uniform(0.9, 1.1)))
        
        # 2. 店主の「本日の焼成数」を 2個〜120個 の間で幅広くランダムに決める
        # （極端に少ない日、ちょうど良い日、作りすぎた日をすべてAIに経験させる）
        baked = int(np.random.randint(2, 121))
        
        # 3. 実際に売れた数 ＝ 「焼成数」と「本当の需要」の少ない方（焼いた数以上は売れない）
        sold = min(baked, true_demand)
        
        # 4. 売れ残り数 ＝ 焼成数 - 売れた数（需要より少なければ必ず 0 になる）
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
print("需要ベース・全範囲対応のデータ生成完了！データ件数:", len(df))