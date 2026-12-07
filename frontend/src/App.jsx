// mottai/frontend/src/App.jsx

import { useState, useEffect } from 'react';

const API_BASE_URL = 'https://mottai-0jcp.onrender.com';

const CATEGORY_LABELS = {

  savory: '惣菜・揚げパン',

  sandwich: 'サンドイッチ・生モノ',

  plain: '食事パン・菓子パン',

};

function App() {

  const [data, setData] = useState(null);

  const [appliedIds, setAppliedIds] = useState([]);

  // 新規商品登録フォーム用の入力ステート

  const [newName, setNewName] = useState('');

  const [newCategory, setNewCategory] = useState('savory');

  const [newPrice, setNewPrice] = useState(250);

  const [newBaked, setNewBaked] = useState(30);

  const [isAdding, setIsAdding] = useState(false);

  // 閉店時の実測売れ残り入力用ステート（item_id ごとに保持）

  const [actualInputs, setActualInputs] = useState({});

  const [isRecordingAll, setIsRecordingAll] = useState(false);

  const loadDashboard = () => {

    fetch(`${API_BASE_URL}/api/dashboard`)

      .then((res) => res.json())

      .then((resData) => {

        setData(resData);

        const initInputs = {};

        resData.alerts.forEach((item) => {

          initInputs[item.item_id] = item.predicted_unsold;

        });

        setActualInputs(initInputs);

      })

      .catch((err) => console.error("取得エラー:", err));

  };

  useEffect(() => {

    loadDashboard();

  }, []);

  // 焼成数を変更してDB更新＆再計算させる関数

  const handleCountChange = async (itemId, rawValue, category) => {

    const newCount = parseInt(rawValue, 10);

    if (isNaN(newCount) || newCount < 1) {

      setData((prev) => ({

        ...prev,

        alerts: prev.alerts.map((item) =>

          item.item_id === itemId ? { ...item, baked_count: rawValue === '' ? '' : 1 } : item

        ),

      }));

      return;

    }

    setData((prev) => ({

      ...prev,

      alerts: prev.alerts.map((item) =>

        item.item_id === itemId ? { ...item, baked_count: newCount } : item

      ),

    }));

    try {

      const res = await fetch(`${API_BASE_URL}/api/predict`, {

        method: 'POST',

        headers: { 'Content-Type': 'application/json' },

        body: JSON.stringify({ item_id: itemId, baked_count: newCount, category }),

      });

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

    } catch (err) {

      console.error("再計算エラー:", err);

    }

  };

  // 新しい商品をDBに登録してAI予測を実行する関数

  const handleAddItem = async (e) => {

    e.preventDefault();

    if (!newName.trim() || newBaked < 1) return;

    setIsAdding(true);

    try {

      const res = await fetch(`${API_BASE_URL}/api/items`, {

        method: 'POST',

        headers: { 'Content-Type': 'application/json' },

        body: JSON.stringify({

          item_name: newName.trim(),

          category: newCategory,

          price: Number(newPrice),

          baked_count: Number(newBaked),

        }),

      });

      if (!res.ok) throw new Error("登録失敗");

      const newItem = await res.json();

      setData((prev) => ({

        ...prev,

        alerts: [newItem, ...prev.alerts],

      }));

      setActualInputs((prev) => ({ ...prev, [newItem.item_id]: newItem.predicted_unsold }));

      setNewName('');

      setNewCategory('savory');

      setNewPrice(250);

      setNewBaked(30);

    } catch (err) {

      console.error("商品追加エラー:", err);

      alert("商品の登録に失敗しました。サーバーの接続を確認してください。");

    } finally {

      setIsAdding(false);

    }

  };

  // 商品を削除する関数

  const handleDeleteItem = async (itemId, itemName) => {

    if (!window.confirm(`「${itemName}」をリストから削除しますか？`)) return;

    setData((prev) => ({

      ...prev,

      alerts: prev.alerts.filter((item) => item.item_id !== itemId),

    }));

    try {

      await fetch(`${API_BASE_URL}/api/items/${itemId}`, {

        method: 'DELETE',

      });

    } catch (err) {

      console.error("削除エラー:", err);

      alert("削除の保存に失敗しました。再読み込みして確認してください。");

    }

  };

  // 全商品の実測売れ残り数を1つのボタンでまとめて記録＆自動AI学習する関数（確認ダイアログ＋同日ロック付き）

  const handleRecordAllActuals = async () => {

    if (!data || data.alerts.length === 0 || data.is_recorded_today) return;

    const payloadRecords = [];

    const summaryLines = [];

    for (const item of data.alerts) {

      const actualVal = Number(actualInputs[item.item_id] ?? 0);

      if (isNaN(actualVal) || actualVal < 0 || actualVal > item.baked_count) {

        alert(`「${item.item_name}」の実測売れ残り数は 0 〜 ${item.baked_count} 個の間で入力してください。`);

        return;

      }

      payloadRecords.push({

        item_id: item.item_id,

        item_name: item.item_name,

        category: item.category,

        baked_count: Number(item.baked_count),

        actual_unsold: actualVal,

      });

      summaryLines.push(`・${item.item_name}：焼成 ${item.baked_count}個 ／ 売れ残り ${actualVal}個`);

    }

    // 確認ダイアログを表示

    const confirmMessage =

      `以下の内容で本日（${data.today_date}）の実績を記録し、AIを再学習しますか？\n\n` +

      `${summaryLines.join('\n')}\n\n` +

      `※ 実績の記録は1日1回のみ実行できます。`;

    if (!window.confirm(confirmMessage)) return;

    setIsRecordingAll(true);

    try {

      const res = await fetch(`${API_BASE_URL}/api/records/bulk`, {

        method: 'POST',

        headers: { 'Content-Type': 'application/json' },

        body: JSON.stringify({ records: payloadRecords }),

      });

      const resData = await res.json();

      if (!res.ok) {

        alert(resData.detail || "一括記録に失敗しました");

        loadDashboard();

        return;

      }

      alert(`🎉 ${resData.message}\n最新の予測に反映します！`);

      loadDashboard();

    } catch (err) {

      console.error("一括記録エラー:", err);

      alert("実績の一括記録に失敗しました。サーバーの接続を確認してください。");

    } finally {

      setIsRecordingAll(false);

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

      {/* 新規商品登録フォーム */}
      <section style={{ marginTop: 20, padding: 16, backgroundColor: '#fdf8f3', border: '1px solid #f0d9c4', borderRadius: 10 }}>
        <h2 style={{ margin: '0 0 12px', fontSize: 16, color: '#8c4a19' }}>＋ 新しいパンを登録して予測</h2>
        <form onSubmit={handleAddItem} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input

              type="text"

              placeholder="商品名（例：カツサンド、塩パン）"

              value={newName}

              onChange={(e) => setNewName(e.target.value)}

              required

              style={{ flex: 2, minWidth: 160, padding: 8, borderRadius: 6, border: '1px solid #ccc' }}

            />
            <select

              value={newCategory}

              onChange={(e) => setNewCategory(e.target.value)}

              style={{ flex: 1, minWidth: 150, padding: 8, borderRadius: 6, border: '1px solid #ccc', backgroundColor: '#fff' }}
            >
              <option value="savory">惣菜・揚げパン</option>
              <option value="sandwich">サンドイッチ・生モノ</option>
              <option value="plain">食事パン・菓子パン</option>
            </select>
          </div>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <input

                type="number"

                min="1"

                value={newPrice}

                onChange={(e) => setNewPrice(e.target.value)}

                required

                style={{ width: 70, padding: 8, borderRadius: 6, border: '1px solid #ccc' }}

              />
              <span style={{ fontSize: 13 }}>円</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <input

                type="number"

                min="1"

                value={newBaked}

                onChange={(e) => setNewBaked(e.target.value)}

                required

                style={{ width: 65, padding: 8, borderRadius: 6, border: '1px solid #ccc' }}

              />
              <span style={{ fontSize: 13 }}>個焼成</span>
            </div>
          </div>
          <button

            type="submit"

            disabled={isAdding}

            style={{

              padding: '10px 0',

              backgroundColor: '#d35400',

              color: 'white',

              border: 'none',

              borderRadius: 6,

              fontWeight: 'bold',

              cursor: isAdding ? 'wait' : 'pointer',

            }}
          >

            {isAdding ? 'データベースに保存・予測中...' : '商品を登録して余剰を予測する'}
          </button>
        </form>
      </section>

      {/* 商品一覧・予測カード */}
      <main style={{ marginTop: 24 }}>
        <h2 style={{ fontSize: 18 }}>本日の売れ残り予測・仕込み調整（{data.alerts.length}品）</h2>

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
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <span style={{ display: 'inline-block', fontSize: 11, backgroundColor: '#eee', color: '#555', padding: '2px 8px', borderRadius: 4, marginBottom: 4 }}>

                    {CATEGORY_LABELS[item.category] || 'パン'}
                  </span>
                  <h3 style={{ margin: 0 }}>{item.item_name}</h3>
                  <span style={{ fontSize: 12, color: '#888' }}>定価: {item.price}円</span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
                  <span style={{ backgroundColor: badgeColor, color: '#fff', padding: '4px 10px', borderRadius: 12, fontSize: 12, fontWeight: 'bold' }}>

                    リスク: {item.risk_level}
                  </span>
                  <button

                    type="button"

                    onClick={() => handleDeleteItem(item.item_id, item.item_name)}

                    style={{

                      backgroundColor: 'transparent',

                      border: '1px solid #ddd',

                      color: '#888',

                      borderRadius: 4,

                      padding: '2px 8px',

                      fontSize: 11,

                      cursor: 'pointer'

                    }}
                  >

                    🗑️ 削除
                  </button>
                </div>
              </div>

              {/* 仕込み数の調整コントロール */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '12px 0', backgroundColor: '#f5f5f5', padding: 10, borderRadius: 6 }}>
                <span style={{ fontSize: 14 }}>本日の焼成数:</span>
                <button

                  type="button"

                  onClick={() => handleCountChange(item.item_id, (Number(item.baked_count) || 0) - 5, item.category)}

                  style={{ padding: '6px 12px', fontSize: 15, cursor: 'pointer' }}
                >

                  -5
                </button>
                <input

                  type="number"

                  min="1"

                  value={item.baked_count}

                  onChange={(e) => handleCountChange(item.item_id, e.target.value, item.category)}

                  style={{

                    width: 65,

                    padding: '6px',

                    fontSize: 16,

                    fontWeight: 'bold',

                    textAlign: 'center',

                    borderRadius: 6,

                    border: '1px solid #bbb'

                  }}

                />
                <span style={{ fontSize: 14 }}>個</span>
                <button

                  type="button"

                  onClick={() => handleCountChange(item.item_id, (Number(item.baked_count) || 0) + 5, item.category)}

                  style={{ padding: '6px 12px', fontSize: 15, cursor: 'pointer' }}
                >

                  +5
                </button>
              </div>

              <p style={{ margin: '8px 0', fontSize: 15 }}>

                AI余剰予測: <strong style={{ color: '#d9534f', fontSize: 18 }}>{item.predicted_unsold} 個</strong>
              </p>
              <p style={{ margin: '4px 0 12px', fontSize: 13, color: '#666' }}>

                根拠: {item.action.reason}
              </p>

              {item.action.discount_rate > 0 ? (
                <button

                  type="button"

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

              {/* 閉店時の実測売れ残り入力欄 */}
              <div style={{

                marginTop: 12,

                paddingTop: 10,

                borderTop: '1px dashed #ddd',

                display: 'flex',

                alignItems: 'center',

                justifyContent: 'space-between',

                gap: 8

              }}>
                <span style={{ fontSize: 13, fontWeight: 'bold', color: data.is_recorded_today ? '#999' : '#444' }}>

                  📝 閉店時の実測売れ残り:
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input

                    type="number"

                    min="0"

                    max={item.baked_count}

                    disabled={data.is_recorded_today}

                    value={actualInputs[item.item_id] ?? 0}

                    onChange={(e) => setActualInputs((prev) => ({ ...prev, [item.item_id]: e.target.value }))}

                    style={{

                      width: 65,

                      padding: '6px',

                      borderRadius: 4,

                      border: '1px solid #bbb',

                      textAlign: 'center',

                      fontWeight: 'bold',

                      backgroundColor: data.is_recorded_today ? '#eee' : '#fff',

                      color: data.is_recorded_today ? '#888' : '#000'

                    }}

                  />
                  <span style={{ fontSize: 13, color: data.is_recorded_today ? '#999' : '#000' }}>個</span>
                </div>
              </div>
            </div>

          );

        })}

        {/* 全商品一括記録＆自動AI学習ボタン（同日記録済みロック付き） */}

        {data.alerts.length > 0 && (
          <section style={{ marginTop: 20, marginBottom: 24, padding: 16, backgroundColor: '#f4f6f9', border: '1px solid #d0d7de', borderRadius: 10 }}>
            <button

              type="button"

              disabled={isRecordingAll || data.is_recorded_today}

              onClick={handleRecordAllActuals}

              style={{

                width: '100%',

                padding: '14px 0',

                backgroundColor: data.is_recorded_today ? '#95a5a6' : '#2c3e50',

                color: 'white',

                border: 'none',

                borderRadius: 8,

                fontSize: 15,

                fontWeight: 'bold',

                cursor: (isRecordingAll || data.is_recorded_today) ? 'not-allowed' : 'pointer',

              }}
            >

              {data.is_recorded_today

                ? `✅ 本日（${data.today_date}）の実績は記録済みです`

                : isRecordingAll

                  ? '全商品の実績を保存・AI学習中...'

                  : `📝 本日の全商品実績（${data.alerts.length}品）をまとめて記録 ＆ AI学習`}
            </button>
            <p style={{ margin: '8px 0 0', fontSize: 12, color: '#666', textAlign: 'center' }}>

              {data.is_recorded_today

                ? '※ 本日分の記録とAI学習は完了しています。次回は翌日以降に記録できます。'

                : '※ ボタンを押すと確認画面が表示され、確定後に全商品の実績保存とAI再学習が自動実行されます'}
            </p>
          </section>

        )}

        {/* 直近の記録履歴（折りたたみ表示） */}

        {data.recent_history && data.recent_history.length > 0 && (
          <details style={{ marginBottom: 24, padding: 12, backgroundColor: '#fafafa', border: '1px solid #eee', borderRadius: 8, fontSize: 12, color: '#444' }}>
            <summary style={{ cursor: 'pointer', fontWeight: 'bold', color: '#2c3e50' }}>

              📋 最近の記録履歴を見る（直近{data.recent_history.length}件）
            </summary>
            <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>

              {data.recent_history.map((h) => (
                <li key={h.id} style={{ marginBottom: 4 }}>

                  {h.recorded_date}：{h.item_name}（焼成 {h.baked_count}個 ➜ <strong>実測売れ残り {h.actual_unsold}個</strong> / 最高 {h.temp_max}℃）
                </li>

              ))}
            </ul>
          </details>

        )}
      </main>
    </div>

  );

}

export default App;
