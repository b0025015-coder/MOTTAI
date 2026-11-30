// mottai/frontend/src/App.jsx　　　　ｄふぁああああああああああ
import { useState, useEffect } from 'react';

const API_BASE_URL = 'https://mottai.onrender.com'; // 自分たちのRender URL

function App() {
  const [data, setData] = useState(null);
  const [appliedIds, setAppliedIds] = useState([]); // 割引適用済みの商品IDを記録

  useEffect(() => {
    fetch(`${API_BASE_URL}/api/dashboard`)
      .then((res) => res.json())
      .then((resData) => setData(resData))
      .catch((err) => console.error("取得エラー:", err));
  }, []);

  // 焼成数を変更してバックエンドに再計算させる関数
  const handleCountChange = async (itemId, newCount) => {
    if (newCount < 1) return;

    // まず画面上の焼成数を即座に更新
    setData((prev) => ({
      ...prev,
      alerts: prev.alerts.map((item) =>
        item.item_id === itemId ? { ...item, baked_count: newCount } : item
      ),
    }));

    // B君の新しい POST API を叩いて予測を再計算
    try {
      const res = await fetch(`${API_BASE_URL}/api/predict`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ item_id: itemId, baked_count: newCount }),
      });
      const updated = await res.json();

      // 返ってきた新しい予測結果で画面を更新
      setData((prev) => ({
        ...prev,
        alerts: prev.alerts.map((item) =>
          item.item_id === itemId
            ? {
              ...item,
              predicted_unsold: updated.predicted_unsold,
              risk_level: updated.risk_level,
              action: {
                ...item.action,
                discount_rate: updated.discount_rate,
                target_time: updated.target_time,
              },
            }
            : item
        ),
      }));
    } catch (err) {
      console.error("再計算エラー:", err);
    }
  };

  // 割引適用＆SNS告知文コピー関数
  const handleApplyDiscount = (item) => {
    setAppliedIds((prev) => [...prev, item.item_id]);
    const snsText = `【本日のお得情報🥐】\n当店自慢の「${item.item_name}」を本日【${item.action.target_time}】より【${item.action.discount_rate}%OFF】でご提供します！売り切れ次第終了です。ぜひお立ち寄りください！ #フードロス削減 #MOTTAI`;

    navigator.clipboard.writeText(snsText);
    alert(`割引を適用し、以下のSNS告知文をコピーしました！\n\n${snsText}`);
  };

  if (!data) return <div style={{ padding: 24 }}>AI予測データを読み込み中...（初回は30秒ほどかかる場合があります）</div>;

  return (
    <div style={{ padding: 20, fontFamily: 'sans-serif', maxWidth: 600, margin: '0 auto' }}>
      <header style={{ borderBottom: '2px solid #eee', paddingBottom: 12 }}>
        <h1 style={{ margin: 0, fontSize: 22 }}>🥐 MOTTAI - {data.store_name}</h1>
        <div style={{ marginTop: 8, color: '#d9534f', fontWeight: 'bold', fontSize: 14 }}>
          天気: {data.weather.summary}（最高 {data.weather.temp_max}℃ / 前日比 {data.weather.temp_diff}℃ / 降水量 {data.weather.precipitation}mm）
        </div>
      </header>

      <main style={{ marginTop: 20 }}>
        <h2 style={{ fontSize: 18 }}>本日の売れ残り予測・仕込み調整</h2>
        {data.alerts.map((item) => {
          const isApplied = appliedIds.includes(item.item_id);
          const badgeColor = item.risk_level === 'HIGH' ? '#ff4d4f' : item.risk_level === 'MEDIUM' ? '#faad14' : '#52c41a';

          return (
            <div key={item.item_id} style={{
              border: '1px solid #ddd',
              borderRadius: 10,
              padding: 16,
              marginBottom: 16,
              backgroundColor: item.risk_level === 'HIGH' ? '#fff9f8' : '#ffffff'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ margin: 0 }}>{item.item_name}</h3>
                <span style={{ backgroundColor: badgeColor, color: '#fff', padding: '4px 10px', borderRadius: 12, fontSize: 12, fontWeight: 'bold' }}>
                  リスク: {item.risk_level}
                </span>
              </div>

              {/* 仕込み数の調整コントロール */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '12px 0', backgroundColor: '#f5f5f5', padding: 10, borderRadius: 6 }}>
                <span style={{ fontSize: 14 }}>本日の焼成数:</span>
                <button onClick={() => handleCountChange(item.item_id, item.baked_count - 5)} style={{ padding: '4px 12px', fontSize: 16 }}>-5</button>
                <strong style={{ fontSize: 18 }}>{item.baked_count} 個</strong>
                <button onClick={() => handleCountChange(item.item_id, item.baked_count + 5)} style={{ padding: '4px 12px', fontSize: 16 }}>+5</button>
              </div>

              <p style={{ margin: '8px 0', fontSize: 15 }}>
                AI余剰予測: <strong style={{ color: '#d9534f', fontSize: 18 }}>{item.predicted_unsold} 個</strong>
              </p>
              <p style={{ margin: '4px 0 12px', fontSize: 13, color: '#666' }}>
                根拠: {item.action.reason}
              </p>

              {item.action.discount_rate > 0 ? (
                <button
                  disabled={isApplied}
                  onClick={() => handleApplyDiscount(item)}
                  style={{
                    width: '100%',
                    padding: '12px 0',
                    backgroundColor: isApplied ? '#aaa' : '#e67e22',
                    color: 'white',
                    border: 'none',
                    borderRadius: 6,
                    fontWeight: 'bold',
                    cursor: isApplied ? 'default' : 'pointer',
                  }}
                >
                  {isApplied
                    ? `✅ ${item.action.target_time}〜 ${item.action.discount_rate}%OFF 適用済み`
                    : `${item.action.target_time} 〜 ${item.action.discount_rate}%OFF を適用 ＆ SNS告知コピー`}
                </button>
              ) : (
                <div style={{ textAlign: 'center', padding: 8, backgroundColor: '#f6ffed', color: '#389e0d', borderRadius: 6, fontSize: 13 }}>
                  ✨ 値引き不要（完売見込み）
                </div>
              )}
            </div>
          );
        })}
      </main>
    </div>
  );
}

export default App;