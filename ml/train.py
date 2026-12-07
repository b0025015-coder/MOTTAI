# mottai/ml/train.py
import pandas as pd
import lightgbm as lgb
from sklearn.model_selection import train_test_split
from sklearn.metrics import mean_absolute_error
import joblib

df = pd.read_csv("bakery_sales_dummy.csv")

features = ["item_id", "day_of_week", "is_weekend", "temp_max", "temp_diff", "is_rainy", "baked_count"]
X = df[features]
y = df["unsold_count"]

X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)

model = lgb.LGBMRegressor(n_estimators=100, learning_rate=0.05, random_state=42)
model.fit(X_train, y_train)

preds = model.predict(X_test)
print(f"平均誤差（MAE）: {mean_absolute_error(y_test, preds):.2f} 個")

# AIが重視した項目のランキングを表示（プレゼン資料に使える！）
print("\n=== AIが予測で重視した要素ランキング ===")
for name, imp in sorted(zip(features, model.feature_importances_), key=lambda x: x[1], reverse=True):
    print(f"・{name}: {imp}")

joblib.dump(model, "model.pkl")