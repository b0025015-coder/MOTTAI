# mottai/ml/predictor.py
import joblib
import pandas as pd

class BreadPredictor:
    def __init__(self, model_path="model.pkl"):
        self.model = joblib.load(model_path)

    def predict_unsold(self, item_id: int, day_of_week: int, is_weekend: int, temp_max: float, temp_diff: float, is_rainy: int, baked_count: int) -> int:
        df_input = pd.DataFrame([{
            "item_id": item_id,
            "day_of_week": day_of_week,
            "is_weekend": is_weekend,
            "temp_max": temp_max,
            "temp_diff": temp_diff,
            "is_rainy": is_rainy,
            "baked_count": baked_count
        }])
        pred = self.model.predict(df_input)[0]
        return max(0, int(round(pred)))