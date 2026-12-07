import { useState } from 'react'
import './index.css' // ← main.jsx側で読み込まれていないケースを考慮して直接インポート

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

  // 商品ごとの「値引き適用済み状態」を管理
  const [appliedDiscounts, setAppliedDiscounts] = useState({})

  const showToast = (msg) => {
    setToastMessage(msg)
    setTimeout(() => setToastMessage(""), 4000)
  }

  // SNS告知用テキストの生成＆コピー
  const copySnsText = (itemName, rate) => {
    const text = `【本日限定タイムセール🥐】\nお足元の悪い中ありがとうございます！ただいまより焼きたて「${itemName}」を【${rate}%OFF】にて販売いたします！ぜひお立ち寄りください✨ #MOTTAI #フードロス削減 #パン屋`
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text)
    }
    return text
  }

  // ワンタップ値引き適用処理
  const handleApplyDiscount = (item) => {
    const rate = selectedRates[item.item_id]
    const now = new Date()
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`

    setAppliedDiscounts((prev) => ({
      ...prev,
      [item.item_id]: { rate, time: timeStr }
    }))

    copySnsText(item.name, rate)
    showToast(`【${item.name}】を ${rate}%OFF で確定！SNS告知文もコピーしました📋`)
  }

  // 適用解除
  const handleCancelDiscount = (itemId) => {
    setAppliedDiscounts((prev) => {
      const next = { ...prev }
      delete next[itemId]
      return next
    })
    showToast("値引き設定を取り消しました")
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 p-4 md:p-8 font-sans">
      {/* トースト通知 */}
      {toastMessage && (
        <div className="fixed top-4 right-4 z-50 bg-emerald-600 text-white px-4 py-3 rounded-lg shadow-lg text-sm font-medium max-w-md transition-all">
          ✓ {toastMessage}
        </div>
      )}

      <div className="max-w-4xl mx-auto space-y-6">
        {/* ヘッダー */}
        <header className="flex justify-between items-center border-b border-slate-200 pb-4">
          <div>
            <span className="text-xs font-bold tracking-wider text-amber-600 uppercase">MOTTAI for Bakery</span>
            <h1 className="text-2xl font-bold text-slate-900">店主向け売れ残り警戒アラート</h1>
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
              const applied = appliedDiscounts[item.item_id]
              const currentRate = selectedRates[item.item_id]
              const isOverridden = currentRate !== item.recommended_action.discount_rate