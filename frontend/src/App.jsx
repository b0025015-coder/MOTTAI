import { useState, useEffect } from 'react';

const API_BASE_URL = 'https://mottai-0jcp.onrender.com';

// 新規商品追加時やAPIエラー時にフロント側でリスク・予測を計算する関数
function calculateLocalPrediction(bakedCount, weather) {
  let unsoldRatio = 0.2; // 基本余剰率 20%
  if (weather?.precipitation > 0 || weather?.summary?.includes('雨')) {
    unsoldRatio += 0.2; // 雨なら客足減で余剰増
  }
  if (weather?.temp_diff <= -3) {
    unsoldRatio += 0.05;
  }

  const predicted_unsold = Math.max(0, Math.round(bakedCount * unsoldRatio));
  const rate = bakedCount > 0 ? predicted_unsold / bakedCount : 0;

  if (rate >= 0.35) {
    return {
      predicted_unsold,
      risk_level: 'HIGH',
      discount_rate: 30,
      target_time: '15:00',
      reason: '天候悪化・仕込み過多による売れ残りリスク大（自動試算）',
    };
  } else if (rate >= 0.2) {
    return {
      predicted_unsold,
      risk_level: 'MEDIUM',
      discount_rate: 20,
      target_time: '16:00',
      reason: '夕方以降の客足鈍化を想定した早めの値引き推奨（自動試算）',
    };
  }
  return {
    predicted_unsold,
    risk_level: 'LOW',
    discount_rate: 0,
    target_time: '-',
    reason: '天候と仕込み数のバランスが良く完売見込み（自動試算）',
  };
}

function App() {
  const [data, setData] = useState(null);
  const [appliedIds, setAppliedIds] = useState([]);

  // 新しい商品追加フォーム用のState
  const [newItemName, setNewItemName] = useState('');
  const [newBakedCount, setNewBakedCount] = useState(20);

  useEffect(() => {
    fetch(`${API_BASE_URL}/api/dashboard`)
      .then((res) => res.json())
      .then((resData) => setData(resData))
      .catch((err) => console.error('取得エラー:', err));
  }, []);

  // 焼成数を変更して再計算させる関数（-5/+5ボタン ＆ 直接入力の両対応）
  const handleCountChange = async (itemId, rawValue) => {
    const newCount = Number(rawValue);
    if (isNaN(newCount) || newCount < 0) return;

    // 1. まず画面上の焼成数を即座に更新
    setData((prev) => ({
      ...prev,
      alerts: prev.alerts.map((item) =>
        item.item_id === itemId ? { ...item, baked_count: newCount } : item
      ),
    }));

    if (newCount === 0) return;

    // 2. B君の POST API を叩いて予測を再計算（未登録商品やエラー時はローカル計算にフォールバック）
    try {
      const res = await fetch(`${API_BASE_URL}/api/predict`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ item_id: itemId, baked_count: newCount }),
      });

      if (!res.ok) throw new Error('Predict API error');
      const updated = await res.json();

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
    } catch {
      // 新規追加した商品などバックエンドDBに無いIDの場合はフロント側で即座に再計算
      setData((prev) => {
        const localPred = calculateLocalPrediction(newCount, prev.weather);
        return {
          ...prev,
          alerts: prev.alerts.map((item) =>
            item.item_id === itemId
              ? {
                ...item,
                predicted_unsold: localPred.predicted_unsold,
                risk_level: localPred.risk_level,
                action: {
                  discount_rate: localPred.discount_rate,
                  target_time: localPred.target_time,
                  reason: localPred.reason,
                },
              }
              : item
          ),
        };
      });
    }
  };

  // 新しい商品をリストに追加する関数
  const handleAddItem = (e) => {
    e.preventDefault();
    const trimmedName = newItemName.trim();
    const count = Number(newBakedCount);

    if (!trimmedName || isNaN(count) || count < 1) {
      alert('商品名と1以上の焼成数を入力してください。');
      return;
    }

    const localPred = calculateLocalPrediction(count, data.weather);

    const newItem = {
      item_id: Date.now(), // 重複しない仮IDを発行
      item_name: trimmedName,
      baked_count: count,
      predicted_unsold: localPred.predicted_unsold,
      risk_level: localPred.risk_level,
      action: {
        discount_rate: localPred.discount_rate,
        target_time: localPred.target_time,
        reason: localPred.reason,
      },
    };

    setData((prev) => ({
      ...prev,
      alerts: [newItem, ...prev.alerts], // 一番上に追加
    }));

    // 入力欄をリセット
    setNewItemName('');
    setNewBakedCount(20);
  };

  // 割引適用＆SNS告知文コピー関数
  const handleApplyDiscount = (item) => {
    setAppliedIds((prev) => [...prev, item.item_id]);
    const snsText = `【本日のお得情報🥐】\n当店自慢の「${item.item_name}」を本日【${item.action.target_time}】より【${item.action.discount_rate}%OFF】でご提供します！売り切れ次第終了です。ぜひお立ち寄りください！ #フードロス削減 #MOTTAI`;

    navigator.clipboard.writeText(snsText);
    alert(`割引を適用し、以下のSNS告知文をコピーしました！\n\n${snsText}`);
  };

  if (!data) {
    return (
      <div style={{ padding: 24 }}>
        AI予測データを読み込み中...（初回は30秒ほどかかる場合があります）
      </div>
    );
  }

  return (
    <div style={{ padding: 20, fontFamily: 'sans-serif', maxWidth: 600, margin: '0 auto' }}>
      <header style={{ borderBottom: '2px solid #eee', paddingBottom: 12 }}>
        <h1 style={{ margin: 0, fontSize: 22 }}>🥐 MOTTAI - {data.store_name}</h1>
        <div style={{ marginTop: 8, color: '#d9534f', fontWeight: 'bold', fontSize: 14 }}>
          天気: {data.weather.summary}（最高 {data.weather.temp_max}℃ / 前日比 {data.weather.temp_diff}℃ / 降水量 {data.weather.precipitation}mm）
        </div>
      </header>

      {/* ★ 新規追加：新しい商品の追加フォーム */}
      <section
        style={{
          marginTop: 20,
          padding: 16,
          backgroundColor: '#f8f9fa',
          borderRadius: 10,
          border: '1px solid #e2e8f0',
        }}
      >
        <h2 style={{ margin: '0 0 12px', fontSize: 16 }}>➕ 新しい商品を予測リストに追加</h2>
        <form onSubmit={handleAddItem} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            type="text"
            placeholder="商品名（例: 塩バターパン）"
            value={newItemName}
            onChange={(e) => setNewItemName(e.target.value)}
            style={{
              flex: '1 1 200px',
              padding: '8px 12px',
              borderRadius: 6,
              border: '1px solid #ccc',
              fontSize: 14,
            }}
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <input
              type="number"
              min="1"
              value={newBakedCount}
              onChange={(e) => setNewBakedCount(e.target.value)}
              style={{
                width: 70,
                padding: '8px',
                borderRadius: 6,
                border: '1px solid #ccc',
                fontSize: 14,
                textAlign: 'right',
              }}
            />
            <span style={{ fontSize: 14 }}>個</span>
          </div>
          <button
            type="submit"
            style={{
              padding: '8px 16px',
              backgroundColor: '#2b6cb0',
              color: '#fff',
              border: 'none',
              borderRadius: 6,
              fontWeight: 'bold',
              cursor: 'pointer',
              fontSize: 14,
            }}
          >
            追加して予測
          </button>
        </form>
      </section>

      <main style={{ marginTop: 20 }}>
        <h2 style={{ fontSize: 18 }}>本日の売れ残り予測・仕込み調整</h2>
        {data.alerts.map((item) => {
          const isApplied = appliedIds.includes(item.item_id);
          const badgeColor =
            item.risk_level === 'HIGH'
              ? '#ff4d4f'
              : item.risk_level === 'MEDIUM'
                ? '#faad14'
                : '#52c41a';

          return (
            <div
              key={item.item_id}
              style={{
                border: '1px solid #ddd',
                borderRadius: 10,
                padding: 16,
                marginBottom: 16,
                backgroundColor: item.risk_level === 'HIGH' ? '#fff9f8' : '#ffffff',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ margin: 0 }}>{item.item_name}</h3>
                <span
                  style={{
                    backgroundColor: badgeColor,
                    color: '#fff',
                    padding: '4px 10px',
                    borderRadius: 12,
                    fontSize: 12,
                    fontWeight: 'bold',
                  }}
                >
                  リスク: {item.risk_level}
                </span>
              </div>

              {/* ★ 変更：仕込み数の調整コントロール（直接入力 ＋ -5/+5ボタン） */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  margin: '12px 0',
                  backgroundColor: '#f5f5f5',
                  padding: 10,
                  borderRadius: 6,
                }}
              >
                <span style={{ fontSize: 14 }}>本日の焼成数:</span>
                <button
                  onClick={() => handleCountChange(item.item_id, item.baked_count - 5)}
                  style={{ padding: '4px 10px', fontSize: 15, cursor: 'pointer' }}
                >
                  -5
                </button>
                <input
                  type="number"
                  min="1"
                  value={item.baked_count}
                  onChange={(e) => handleCountChange(item.item_id, e.target.value)}
                  style={{
                    width: 65,
                    padding: '4px 6px',
                    fontSize: 17,
                    fontWeight: 'bold',
                    textAlign: 'center',
                    borderRadius: 4,
                    border: '1px solid #ccc',
                  }}
                />
                <span style={{ fontSize: 14, fontWeight: 'bold' }}>個</span>
                <button
                  onClick={() => handleCountChange(item.item_id, item.baked_count + 5)}
                  style={{ padding: '4px 10px', fontSize: 15, cursor: 'pointer' }}
                >
                  +5
                </button>
              </div>

              <p style={{ margin: '8px 0', fontSize: 15 }}>
                AI余剰予測:{' '}
                <strong style={{ color: '#d9534f', fontSize: 18 }}>
                  {item.predicted_unsold} 個
                </strong>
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
                <div
                  style={{
                    textAlign: 'center',
                    padding: 8,
                    backgroundColor: '#f6ffed',
                    color: '#389e0d',
                    borderRadius: 6,
                    fontSize: 13,
                  }}
                >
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