import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css' // ← この行があるか確認
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
// チームで合意したモックJSONデータ
const initialData = {
  date: "2026-11-09",
  weather: {
    summary: "雨のち曇り",
    temp_max: 16.5,
    temp_diff: -4.0,
    rainfall_probability_evening: 80
  },
  items: [
    {
      item_id: 1,
      name: "自家製カレーパン",
      baked_count: 40,
      current_stock: 25,
      predicted_remaining: 12,
      risk_level: "HIGH",
      recommended_action: {
        discount_rate: 30,
        action_time: "15:00",
        reason: "夕方からの降雨による客足減と急な冷え込み"
      }
    },
    {
      item_id: 2,
      name: "こだわり食パン (1斤)",
      baked_count: 20,
      current_stock: 12,
      predicted_remaining: 3,
      risk_level: "LOW",
      recommended_action: {
        discount_rate: 0,
        action_time: "-",
        reason: "安定した需要見込み"
      }
    }
  ]
}

export default function App() {
  const [data] = useState(initialData)
  const [toastMessage, setToastMessage] = useState("")

  // 商品ごとの「店主が選択した割引率」を管理（初期値はAIの推奨割引率）
  const [selectedRates, setSelectedRates] = useState(() => {
    const initialRates = {}
    initialData.items.forEach((item) => {
      initialRates[item.item_id] = item.recommended_action.discount_rate || 20
    })
    return initialRates
  })

  // 商品ごとの「値引き適用済み状態」を管理 { [item_id]: { rate: 30, time: "15:02" } }
  const [appliedDiscounts, setAppliedDiscounts] = useState({})

  // トースト通知を出す共通関数
  const showToast = (msg) => {
    setToastMessage(msg)
    setTimeout(() => setToastMessage(""), 4000)
  }

  // SNS告知用テキストの生成＆コピー
  const copySnsText = (itemName, rate) => {
    const text = `【本日限定タイムセール🥐】\nお足元の悪い中ありがとうございます！ただいまより焼きたて「${itemName}」を【${rate}%OFF】にて販売いたします！ぜひお立ち寄りください✨ #MOTTAI #フードロス削減 #パン屋`
    navigator.clipboard.writeText(text)
    return text
  }

  // ワンタップ値引き適用処理
  const handleApplyDiscount = (item) => {
    const rate = selectedRates[item.item_id]
    const now = new Date()
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`

    // 適用済み状態を記録
    setAppliedDiscounts((prev) => ({
      ...prev,
      [item.item_id]: { rate, time: timeStr }
    }))

    // SNS告知文をクリップボードにコピー
    copySnsText(item.name, rate)

    showToast(`【${item.name}】を ${rate}%OFF で確定！SNS告知文もコピーしました📋`)
  }

  // 適用解除（やり直し用）
  const handleCancelDiscount = (itemId) => {
    setAppliedDiscounts((prev) => {
      const next = { ...prev }
      delete next[itemId]
      return next
    })
    showToast("値引き設定を取り消しました")
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 p-4 md:p-8">
      {/* トースト通知 */}
      {toastMessage && (
        <div className="fixed top-4 right-4 z-50 bg-emerald-600 text-white px-4 py-3 rounded-lg shadow-lg text-sm font-medium max-w-md transition-all">
          ✓ {toastMessage}
        </div>
      )}

      <div className="max-w-4xl mx-auto space-y-6">
        {/* ヘッダー */}
        <header className="flex justify-between items-center border-b pb-4">
          <div>
            <span className="text-xs font-bold tracking-wider text-amber-600 uppercase">MOTTAI for Bakery</span>
            <h1 className="text-2xl font-bold">店主向け売れ残り警戒アラート</h1>
          </div>
          <div className="text-right text-sm text-slate-500">
            日付: <span className="font-semibold text-slate-700">{data.date}</span>
          </div>
        </header>

        {/* 1. お天気サマリーカード */}
        <section className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200">
          <h2 className="text-sm font-semibold text-slate-500 mb-3">本日のお天気 & 来客予測</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-center">
            <div className="bg-slate-50 p-3 rounded-xl">
              <div className="text-xs text-slate-500">天候</div>
              <div className="text-lg font-bold text-slate-800 mt-1">{data.weather.summary}</div>
            </div>
            <div className="bg-slate-50 p-3 rounded-xl">
              <div className="text-xs text-slate-500">最高気温</div>
              <div className="text-lg font-bold text-slate-800 mt-1">{data.weather.temp_max}℃</div>
            </div>
            <div className="bg-slate-50 p-3 rounded-xl">
              <div className="text-xs text-slate-500">前日差</div>
              <div className="text-lg font-bold text-blue-600 mt-1">{data.weather.temp_diff}℃</div>
            </div>
            <div className="bg-amber-50 p-3 rounded-xl border border-amber-200">
              <div className="text-xs text-amber-700 font-semibold">夕方の降水確率</div>
              <div className="text-lg font-extrabold text-amber-800 mt-1">{data.weather.rainfall_probability_evening}%</div>
            </div>
          </div>
          <p className="mt-3 text-xs text-amber-800 bg-amber-50/60 p-2.5 rounded-lg border border-amber-100">
            ⚠️ <strong>現場注意メモ:</strong> 夕方から雨天・急な冷え込み予報。夕方ピーク時の客足減少が見込まれます。
          </p>
        </section>

        {/* 2. 商品別アラート & アクションカード */}
        <section className="space-y-4">
          <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
            <span>売れ残り警戒リスト</span>
            <span className="text-xs bg-red-100 text-red-700 font-bold px-2 py-0.5 rounded-full">
              未対応の警戒 {data.items.filter(i => i.risk_level === "HIGH" && !appliedDiscounts[i.item_id]).length} 件
            </span>
          </h2>

          <div className="grid gap-4 sm:grid-cols-2">
            {data.items.map((item) => {
              const isHighRisk = item.risk_level === "HIGH"
              const applied = appliedDiscounts[item.item_id] // 適用済みならデータが入る
              const currentRate = selectedRates[item.item_id]
              const isOverridden = currentRate !== item.recommended_action.discount_rate

              return (
                <div
                  key={item.item_id}
                  className={`rounded-2xl p-5 shadow-sm border transition-all ${applied
                    ? "bg-slate-100/80 border-emerald-300"
                    : isHighRisk
                      ? "bg-white border-red-300 ring-1 ring-red-200"
                      : "bg-white border-slate-200"
                    }`}
                >
                  <div className="flex justify-between items-start mb-3">
                    <h3 className="font-bold text-lg text-slate-900">{item.name}</h3>
                    {applied ? (
                      <span className="text-xs px-2.5 py-1 rounded-full font-bold bg-emerald-600 text-white">
                        ✓ {applied.rate}%OFF 適用済
                      </span>
                    ) : (
                      <span
                        className={`text-xs px-2.5 py-1 rounded-full font-bold ${isHighRisk
                          ? "bg-red-500 text-white"
                          : "bg-emerald-100 text-emerald-800"
                          }`}
                      >
                        {isHighRisk ? "警戒 (HIGH)" : "順調 (LOW)"}
                      </span>
                    )}
                  </div>

                  {/* 数値情報 */}
                  <div className="grid grid-cols-3 gap-2 bg-slate-50 p-3 rounded-xl mb-4 text-center border border-slate-100">
                    <div>
                      <span className="text-[11px] text-slate-400 block">焼き上げ数</span>
                      <span className="text-base font-bold text-slate-700">{item.baked_count}個</span>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-400 block">現在在庫</span>
                      <span className="text-base font-bold text-slate-700">{item.current_stock}個</span>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-400 block">予測余剰数</span>
                      <span className={`text-base font-extrabold ${isHighRisk && !applied ? "text-red-600" : "text-slate-700"}`}>
                        {item.predicted_remaining}個
                      </span>
                    </div>
                  </div>

                  {/* アクションエリア：適用済み vs 未適用 */}
                  {applied ? (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 space-y-2.5">
                      <div className="flex justify-between items-center text-xs text-emerald-800">
                        <span className="font-bold">🎉 {applied.time} に {applied.rate}%OFF を開始しました</span>
                        <button
                          onClick={() => handleCancelDiscount(item.item_id)}
                          className="text-slate-400 hover:text-slate-600 underline cursor-pointer"
                        >
                          取消
                        </button>
                      </div>
                      <button
                        onClick={() => {
                          copySnsText(item.name, applied.rate)
                          showToast(`【${item.name}】のSNS告知文を再コピーしました📋`)
                        }}
                        className="w-full bg-white hover:bg-emerald-100 text-emerald-700 border border-emerald-300 font-semibold py-2 px-3 rounded-lg text-xs transition-colors cursor-pointer"
                      >
                        📋 SNS告知テキストをもう一度コピー
                      </button>
                    </div>
                  ) : isHighRisk ? (
                    <div className="bg-red-50 border border-red-100 rounded-xl p-3.5 space-y-3">
                      <div className="text-xs text-red-700 leading-relaxed">
                        <span className="font-bold block">💡 AI推奨アクション:</span>
                        {item.recommended_action.action_time} から <strong>{item.recommended_action.discount_rate}%OFF</strong>
                        （理由: {item.recommended_action.reason}）
                      </div>

                      {/* 店主の手動上書き（プルダウン）＋ 確定ボタン */}
                      <div className="flex gap-2">
                        <select
                          value={currentRate}
                          onChange={(e) =>
                            setSelectedRates((prev) => ({
                              ...prev,
                              [item.item_id]: Number(e.target.value)
                            }))
                          }
                          className="bg-white border border-red-200 text-slate-800 font-bold text-sm rounded-lg px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-red-400 cursor-pointer"
                        >
                          <option value={10}>10% OFF</option>
                          <option value={20}>20% OFF</option>
                          <option value={30}>30% OFF (AI推奨)</option>
                          <option value={50}>50% OFF (半額)</option>
                        </select>

                        <button
                          onClick={() => handleApplyDiscount(item)}
                          className="flex-1 bg-red-600 hover:bg-red-700 active:scale-[0.98] text-white font-bold py-2.5 px-3 rounded-lg shadow text-sm transition-all cursor-pointer"
                        >
                          {isOverridden ? `${currentRate}%OFF で上書き適用` : `${currentRate}%OFF を適用する`}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="p-3 text-center text-xs text-slate-400 border border-dashed rounded-xl">
                      現在のところ割引アクションは不要です
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      </div>
    </div>
  )
}