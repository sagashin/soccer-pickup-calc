import React, { useState, useEffect, useMemo } from 'react';
import {
  Car,
  Train,
  MapPin,
  Navigation,
  CheckSquare,
  Square,
  RotateCcw,
  ArrowRight,
  Clock,
  Sparkles,
  Camera,
  Share2,
  Calendar,
  Plus,
  X,
} from 'lucide-react';
import { safeGetItem, safeSetItem } from './utils/storage';

const CUSTOM_ITEMS_STORAGE_KEY = 'soccer_pickup_kids_custom_items_v1';

const PLAYER_CHECKLIST_ITEMS = [
  { id: 'uniform', emoji: '👕', label: 'ユニフォーム' },
  { id: 'spikes', emoji: '👟', label: 'スパイク' },
  { id: 'shinguard', emoji: '🦵', label: 'すねあて' },
  { id: 'bottle', emoji: '💧', label: '水筒' },
  { id: 'towel', emoji: '🧺', label: 'タオル' },
  { id: 'clothes', emoji: '🎒', label: '着替え' },
  { id: 'ball', emoji: '⚽', label: 'ボール' },
];

function getLocalTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getCountdownInfo(travelDate, departureInfo, nowMs) {
  if (!travelDate || !/^\d{4}-\d{2}-\d{2}$/.test(travelDate)) return null;

  const now = new Date(nowMs);
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  if (travelDate === todayIso && departureInfo?.formatted && /^\d{2}:\d{2}$/.test(departureInfo.formatted)) {
    const [hh, mm] = departureInfo.formatted.split(':').map(Number);
    const depDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0);
    if (departureInfo.dayOffset) {
      depDate.setDate(depDate.getDate() + departureInfo.dayOffset);
    }
    const diffMin = Math.ceil((depDate.getTime() - now.getTime()) / 60000);

    if (diffMin <= 0) {
      return {
        tone: 'urgent',
        text: '🚀 出発時間です！',
        sub: '忘れ物がないか最終チェックして出発しよう',
      };
    }
    if (diffMin <= 20) {
      return {
        tone: 'soon',
        text: `🔥 あと ${diffMin}分で出発！もうすぐ`,
        sub: 'シューズと荷物を準備して出よう',
      };
    }
    if (diffMin < 60) {
      return {
        tone: 'today',
        text: `⏰ あと ${diffMin}分で出発`,
        sub: '下の持ち物チェックを済ませておこう',
      };
    }
    const hours = Math.floor(diffMin / 60);
    const mins = diffMin % 60;
    return {
      tone: 'today',
      text: `⏰ あと ${hours}時間${mins > 0 ? `${mins}分` : ''}で出発`,
      sub: '余裕をもって準備しよう',
    };
  }

  const [ty, tm, td] = travelDate.split('-').map(Number);
  const targetDay = new Date(ty, tm - 1, td);
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((targetDay.getTime() - todayStart.getTime()) / 86400000);

  if (diffDays === 1) {
    return {
      tone: 'future',
      text: '📅 明日の予定',
      sub: '前日のうちに持ち物をそろえておこう',
    };
  }
  if (diffDays > 1) {
    return {
      tone: 'future',
      text: `📅 あと ${diffDays}日`,
      sub: '試合・練習に向けて準備しよう',
    };
  }
  return null;
}

export default function KidsModeView({
  activeEvent,
  upcomingEvents = [],
  onSelectEvent,
  departureInfo,
  arrivalTime,
  meetingTime,
  travelDate,
  formattedDateLabel,
  destination,
  isTrainMode,
  onChangeTransportMode,
  estimatedMinutes,
  nearbyStations = [],
  googleMapsUrl,
  loading,
  destCoords = null,
  onExitKidsMode,
  onOpenImageImporter,
  onShareLine,
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [weather, setWeather] = useState(null);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);

  // 会場の天気を遅延取得（destCoords と travelDate があるときのみ）
  useEffect(() => {
    if (typeof destCoords?.lat !== 'number' || typeof destCoords?.lon !== 'number' || !travelDate) {
      setWeather(null);
      return;
    }
    let cancelled = false;
    import('./weatherService.js')
      .then((mod) =>
        mod.fetchWeatherByCoords(destCoords.lat, destCoords.lon, travelDate, destination || '')
      )
      .then((res) => {
        if (!cancelled) {
          setWeather(res && !res.unavailable ? res : null);
        }
      })
      .catch(() => {
        if (!cancelled) setWeather(null);
      });
    return () => {
      cancelled = true;
    };
  }, [destCoords?.lat, destCoords?.lon, travelDate, destination]);

  const storageKey = `soccer_pickup_kids_checklist_v1_${activeEvent?.id || travelDate || 'default'}`;

  const [customItems, setCustomItems] = useState(() => {
    try {
      const raw = safeGetItem(CUSTOM_ITEMS_STORAGE_KEY, null);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [newCustomLabel, setNewCustomLabel] = useState('');

  const [checkedIds, setCheckedIds] = useState(() => {
    try {
      const raw = safeGetItem(storageKey, null);
      return raw ? new Set(JSON.parse(raw)) : new Set();
    } catch {
      return new Set();
    }
  });

  useEffect(() => {
    try {
      const raw = safeGetItem(storageKey, null);
      setCheckedIds(raw ? new Set(JSON.parse(raw)) : new Set());
    } catch {
      setCheckedIds(new Set());
    }
  }, [storageKey]);

  const allChecklistItems = useMemo(
    () => [
      ...PLAYER_CHECKLIST_ITEMS,
      ...customItems.map((c) => ({ id: c.id, emoji: '📌', label: c.label, isCustom: true })),
    ],
    [customItems]
  );

  const toggleChecklistItem = (id) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      safeSetItem(storageKey, JSON.stringify(Array.from(next)));
      return next;
    });
  };

  const handleAddCustomItem = (e) => {
    e.preventDefault();
    const label = newCustomLabel.trim();
    if (!label) return;
    const item = { id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, label };
    setCustomItems((prev) => {
      const next = [...prev, item];
      safeSetItem(CUSTOM_ITEMS_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
    setNewCustomLabel('');
  };

  const handleDeleteCustomItem = (id, e) => {
    e.stopPropagation();
    setCustomItems((prev) => {
      const next = prev.filter((c) => c.id !== id);
      safeSetItem(CUSTOM_ITEMS_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
    setCheckedIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      safeSetItem(storageKey, JSON.stringify(Array.from(next)));
      return next;
    });
  };

  const handleResetChecklist = () => {
    setCheckedIds(new Set());
    safeSetItem(storageKey, JSON.stringify([]));
  };

  const checkedCount = allChecklistItems.filter((item) => checkedIds.has(item.id)).length;
  const allChecked = allChecklistItems.length > 0 && checkedCount === allChecklistItems.length;

  const isRainyForecast =
    Boolean(weather) &&
    (weather.precipProb >= 40 ||
      [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99].includes(weather.code));

  const countdown = useMemo(
    () => getCountdownInfo(travelDate || getLocalTodayIso(), departureInfo, nowMs),
    [travelDate, departureInfo, nowMs]
  );

  const displayMeetingTime = meetingTime || activeEvent?.meetingTime || arrivalTime || '--:--';
  const displayArrivalTime = arrivalTime || displayMeetingTime;
  const displayVenue = destination || activeEvent?.venue || '会場未設定';
  const nearestStation = Array.isArray(nearbyStations) && nearbyStations.length > 0 ? nearbyStations[0] : null;

  return (
    <div
      style={{
        paddingTop: 'max(env(safe-area-inset-top, 0px) + 16px, 20px)',
        paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 2rem)',
      }}
      className="px-4 space-y-4"
    >
      {/* トップバー */}
      <div className="bg-slate-900 text-white rounded-3xl p-3.5 shadow-md border border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-9 h-9 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center text-lg shrink-0">
            ⚽
          </span>
          <div className="min-w-0">
            <div className="text-sm font-black tracking-tight truncate">
              選手モード
            </div>
            <div className="text-[11px] font-bold text-slate-400">
              3ステップかんたん表示
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onExitKidsMode}
          className="px-3.5 py-2 rounded-2xl bg-white/10 hover:bg-white/20 active:scale-95 text-white text-xs font-black border border-white/15 shrink-0 transition"
        >
          通常モードへ戻る
        </button>
      </div>

      {/* STEP 1: 予定表の画像をアップ */}
      <section className="bg-white rounded-3xl p-4 shadow-sm border border-slate-200/90 space-y-2.5">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-black tracking-wider uppercase px-2 py-0.5 rounded-md bg-emerald-600 text-white">
            STEP 1
          </span>
          <h2 className="text-sm font-black text-slate-900">予定表の画像をアップ</h2>
        </div>
        <button
          type="button"
          onClick={() => onOpenImageImporter?.()}
          className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 active:scale-[0.99] text-white font-black text-sm shadow-md flex items-center justify-center gap-2 transition"
        >
          <Camera className="w-5 h-5" />
          <span>📷 予定表の画像をアップ</span>
        </button>
      </section>

      {/* STEP 2: 予定を選ぶ */}
      <section className="bg-white rounded-3xl p-4 shadow-sm border border-slate-200/90 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-black tracking-wider uppercase px-2 py-0.5 rounded-md bg-slate-900 text-white">
              STEP 2
            </span>
            <h2 className="text-sm font-black text-slate-900">📅 予定を選ぶ</h2>
          </div>
          {upcomingEvents.length > 0 && (
            <span className="text-[11px] font-extrabold text-slate-500">
              {upcomingEvents.length}件
            </span>
          )}
        </div>

        {upcomingEvents.length === 0 ? (
          <div className="bg-slate-50 border border-dashed border-slate-300 rounded-2xl p-5 text-center space-y-1.5">
            <Calendar className="w-6 h-6 text-slate-400 mx-auto" />
            <div className="text-xs font-black text-slate-700">
              登録されている予定がありません
            </div>
            <div className="text-[11px] font-bold text-slate-500">
              上のボタンから予定表の画像を取り込もう
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <div
              className="flex items-stretch gap-2 overflow-x-auto pb-1"
              style={{ scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch' }}
            >
              {upcomingEvents.map((ev) => {
                const isSelected = activeEvent?.id === ev.id;
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => onSelectEvent?.(ev)}
                    className={`min-w-[165px] max-w-[210px] p-3 rounded-2xl text-left border-2 transition shrink-0 active:scale-95 flex flex-col justify-between gap-1 ${
                      isSelected
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-md'
                        : 'bg-slate-50 text-slate-900 border-slate-200 hover:border-emerald-300 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className={`text-[10px] font-black ${isSelected ? 'text-emerald-100' : 'text-emerald-700'}`}>
                        {ev.dateLabel || ev.dateIso}
                      </span>
                      {ev.meetingTime && (
                        <span
                          className={`text-[10px] font-black px-1.5 py-0.5 rounded-md ${
                            isSelected ? 'bg-white/20 text-white' : 'bg-slate-200/80 text-slate-700'
                          }`}
                        >
                          {ev.meetingTime}集合
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-black truncate">{ev.title}</div>
                    {ev.venue && (
                      <div className={`text-[10px] font-bold truncate flex items-center gap-1 ${isSelected ? 'text-emerald-100' : 'text-slate-500'}`}>
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate">{ev.venue}</span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {activeEvent && (
              <div className="bg-slate-50 border border-slate-200 rounded-2xl px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0 flex-1">
                  <div className="font-black text-slate-900 truncate">{activeEvent.title}</div>
                  <div className="text-[11px] font-bold text-slate-500 truncate">
                    {formattedDateLabel} / {displayVenue}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[10px] font-bold text-slate-500 flex items-center justify-end gap-1">
                    <Clock className="w-3 h-3 text-emerald-600" />
                    <span>集合 {displayMeetingTime}</span>
                  </div>
                  {activeEvent.kickoffTime && (
                    <div className="text-[10px] font-bold text-slate-400">
                      KO {activeEvent.kickoffTime}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* STEP 3: 出発時間を確認 */}
      <section
        className={`rounded-3xl p-5 shadow-lg text-white space-y-4 transition-colors ${
          isTrainMode
            ? 'bg-gradient-to-br from-slate-900 via-indigo-950 to-indigo-900'
            : 'bg-gradient-to-br from-slate-900 via-emerald-950 to-emerald-900'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-black tracking-wider uppercase px-2 py-0.5 rounded-md bg-amber-400 text-slate-950">
              STEP 3
            </span>
            <h2 className="text-sm font-black text-white">🏠 出発時間を確認</h2>
          </div>
          {formattedDateLabel && (
            <span className="text-[11px] font-extrabold text-white/80 bg-white/10 px-2.5 py-0.5 rounded-lg">
              {formattedDateLabel}
            </span>
          )}
        </div>

        {/* 当日カウントダウン */}
        {countdown && (
          <div
            role="status"
            className={`rounded-2xl p-3 text-center border ${
              countdown.tone === 'urgent'
                ? 'bg-rose-600/90 border-rose-300/60 text-white'
                : countdown.tone === 'soon'
                ? 'bg-amber-500/90 border-amber-200/60 text-slate-950'
                : countdown.tone === 'today'
                ? 'bg-emerald-500/25 border-emerald-300/40 text-emerald-100'
                : 'bg-white/10 border-white/15 text-slate-100'
            }`}
          >
            <div className="text-base font-black tracking-tight">{countdown.text}</div>
            <div className={`text-[11px] font-bold mt-0.5 ${countdown.tone === 'soon' ? 'text-slate-900/80' : 'text-white/80'}`}>
              {countdown.sub}
            </div>
          </div>
        )}

        {/* 大きな「🚗 車」「🚃 電車」2択 */}
        <div className="grid grid-cols-2 gap-2 bg-black/30 p-1.5 rounded-2xl">
          <button
            type="button"
            onClick={() => onChangeTransportMode?.('car')}
            className={`py-2.5 px-3 rounded-xl font-black text-sm flex items-center justify-center gap-1.5 transition active:scale-95 ${
              !isTrainMode
                ? 'bg-emerald-500 text-white shadow-md'
                : 'text-white/75 hover:bg-white/10'
            }`}
          >
            <Car className="w-4 h-4" />
            <span>🚗 車</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeTransportMode?.('train')}
            className={`py-2.5 px-3 rounded-xl font-black text-sm flex items-center justify-center gap-1.5 transition active:scale-95 ${
              isTrainMode
                ? 'bg-indigo-500 text-white shadow-md'
                : 'text-white/75 hover:bg-white/10'
            }`}
          >
            <Train className="w-4 h-4" />
            <span>🚃 電車</span>
          </button>
        </div>

        {/* 家を出る時間メイン表示 */}
        {loading ? (
          <div className="py-6 flex flex-col items-center justify-center gap-2">
            <div className="w-8 h-8 border-4 border-white/80 border-t-transparent rounded-full animate-spin" />
            <div className="text-xs font-black text-white/90">ルートを計算中...</div>
          </div>
        ) : (
          <div className="text-center space-y-1">
            <div className="text-xs font-extrabold text-white/80">
              🏠 家を出る時間{estimatedMinutes ? `（移動 約${estimatedMinutes}分）` : ''}
            </div>
            <div className="text-6xl font-black tracking-tight text-amber-300 drop-shadow-sm tabular-nums">
              {departureInfo?.formatted || '--:--'}
            </div>
            {departureInfo?.dayOffset < 0 && (
              <div className="text-xs font-black text-amber-200">※前日の出発時刻です</div>
            )}
          </div>
        )}

        {/* タイムライン表示 */}
        <div className="bg-black/30 rounded-2xl p-3 flex items-center justify-between gap-1 text-center border border-white/10">
          <div className="flex-1 min-w-0">
            <div className="text-[10px] font-bold text-white/70">🏠 家を出る</div>
            <div className="text-sm font-black text-amber-300 tabular-nums">
              {departureInfo?.formatted || '--:--'}
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-white/50 shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="text-[10px] font-bold text-white/70">🏟️ 到着目安</div>
            <div className="text-sm font-black text-white tabular-nums">
              {displayArrivalTime}
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-white/50 shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="text-[10px] font-bold text-white/70">⚽ 集合</div>
            <div className="text-sm font-black text-emerald-300 tabular-nums">
              {displayMeetingTime}
            </div>
          </div>
        </div>

        {/* 電車モード時の最寄り駅 */}
        {isTrainMode && nearestStation && (
          <div className="bg-indigo-950/70 border border-indigo-400/40 rounded-2xl px-3.5 py-2.5 text-center text-xs font-black text-indigo-100">
            🚉 {nearestStation.name}（徒歩約{nearestStation.walkMinutes}分）
          </div>
        )}

        {/* 会場の天気ミニバッジ */}
        {weather && (
          <div className="bg-white/10 border border-white/15 rounded-2xl px-3.5 py-2.5 space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs font-extrabold">
              <div className="flex items-center gap-1.5 min-w-0">
                {weather.Icon && <weather.Icon className="w-4 h-4 text-amber-300 shrink-0" />}
                <span className="truncate">会場の天気: {weather.label}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0 text-[11px] font-black">
                {weather.tempMax != null && weather.tempMin != null && (
                  <span>
                    <span className="text-rose-300">{weather.tempMax}℃</span>
                    <span className="text-white/40 mx-0.5">/</span>
                    <span className="text-sky-300">{weather.tempMin}℃</span>
                  </span>
                )}
                <span className="bg-sky-500/30 text-sky-100 px-1.5 py-0.5 rounded-md">
                  ☔ {weather.precipProb ?? 0}%
                </span>
              </div>
            </div>
            {isRainyForecast && (
              <div className="text-[11px] font-black text-amber-200">
                ☔ 雨予報！着替え・タオルを多めに
              </div>
            )}
          </div>
        )}

        {/* 主役ボタン2つ */}
        <div className="space-y-2 pt-1">
          {googleMapsUrl && (
            <a
              href={googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full bg-amber-400 hover:bg-amber-300 active:scale-[0.98] text-slate-950 font-black py-3.5 px-4 rounded-2xl shadow-md flex items-center justify-center gap-2 transition text-sm"
            >
              <Navigation className="w-4 h-4 fill-slate-950" />
              <span>🗺️ Googleマップでナビ</span>
            </a>
          )}
          {onShareLine && (
            <button
              type="button"
              onClick={onShareLine}
              className="w-full bg-[#06C755] hover:bg-[#05b34c] active:scale-[0.98] text-white font-black py-3.5 px-4 rounded-2xl shadow-md flex items-center justify-center gap-2 transition text-sm"
            >
              <Share2 className="w-4 h-4" />
              <span>💬 LINEで家族に送る</span>
            </button>
          )}
        </div>
      </section>

      {/* 🎒 持ち物チェック */}
      <section className="bg-white rounded-3xl p-4 shadow-sm border border-slate-200/90 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
            <span>🎒</span>
            <span>持ち物チェック（{checkedCount}/{allChecklistItems.length}）</span>
          </h2>
          {checkedCount > 0 && (
            <button
              type="button"
              onClick={handleResetChecklist}
              className="text-xs font-extrabold text-slate-500 hover:text-rose-600 bg-slate-100 hover:bg-rose-50 px-2.5 py-1 rounded-xl flex items-center gap-1 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>リセット</span>
            </button>
          )}
        </div>

        {allChecked && (
          <div
            role="status"
            className="bg-gradient-to-r from-emerald-600 to-teal-600 text-white rounded-2xl p-3 text-center font-black text-sm shadow-sm flex items-center justify-center gap-1.5"
          >
            <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
            <span>準備完了！⚽</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-2">
          {allChecklistItems.map((item) => {
            const isChecked = checkedIds.has(item.id);
            return (
              <div
                key={item.id}
                className={`w-full rounded-2xl border-2 flex items-center transition ${
                  isChecked
                    ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                    : 'bg-slate-50 border-slate-200 text-slate-900 hover:bg-white'
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleChecklistItem(item.id)}
                  aria-pressed={isChecked}
                  className="flex-1 p-3 flex items-center gap-3 text-left min-w-0 active:scale-[0.99]"
                >
                  {isChecked ? (
                    <CheckSquare className="w-5 h-5 text-emerald-600 shrink-0" />
                  ) : (
                    <Square className="w-5 h-5 text-slate-400 shrink-0" />
                  )}
                  <span className="text-lg leading-none shrink-0" aria-hidden="true">
                    {item.emoji}
                  </span>
                  <span
                    className={`text-sm font-black flex-1 truncate ${
                      isChecked ? 'line-through text-emerald-700/70' : 'text-slate-900'
                    }`}
                  >
                    {item.label}
                  </span>
                </button>
                {item.isCustom && (
                  <button
                    type="button"
                    onClick={(e) => handleDeleteCustomItem(item.id, e)}
                    aria-label={`${item.label}を削除`}
                    className="p-3 text-slate-400 hover:text-rose-600 shrink-0 transition"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* カスタム持ち物追加フォーム */}
        <form onSubmit={handleAddCustomItem} className="flex items-center gap-2 pt-1">
          <input
            type="text"
            value={newCustomLabel}
            onChange={(e) => setNewCustomLabel(e.target.value)}
            placeholder="持ち物を追加（例: 補食・青ユニ・氷嚢）"
            className="flex-1 min-w-0 bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <button
            type="submit"
            disabled={!newCustomLabel.trim()}
            className="bg-emerald-600 hover:bg-emerald-700 active:scale-95 disabled:opacity-50 text-white font-black text-xs px-3.5 py-2 rounded-xl shadow-xs flex items-center gap-1 shrink-0 transition"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>追加</span>
          </button>
        </form>
      </section>

      {/* 画面下部：片手でも押しやすい通常モード復帰ボタン */}
      <div className="pt-2">
        <button
          type="button"
          onClick={onExitKidsMode}
          className="w-full py-3.5 px-4 rounded-2xl bg-slate-200 hover:bg-slate-300 active:scale-[0.99] text-slate-800 font-black text-sm border border-slate-300 shadow-xs transition"
        >
          通常モード（おとな用）へ戻る
        </button>
      </div>
    </div>
  );
}
