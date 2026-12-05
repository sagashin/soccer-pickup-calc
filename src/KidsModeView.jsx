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
} from 'lucide-react';
import { safeGetItem, safeSetItem } from './utils/storage';

const KIDS_CHECKLIST_ITEMS = [
  { id: 'uniform', emoji: '👕', label: 'ユニフォーム' },
  { id: 'spikes', emoji: '👟', label: 'スパイク / シューズ' },
  { id: 'shinguard', emoji: '🦵', label: 'すねあて' },
  { id: 'bottle', emoji: '💧', label: 'すいとう' },
  { id: 'towel', emoji: '🧺', label: 'タオル' },
  { id: 'clothes', emoji: '🎒', label: 'きがえ' },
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
        text: '🚀 しゅっぱつ時間だよ！',
        sub: 'わすれものはないかな？きをつけていってらっしゃい！',
      };
    }
    if (diffMin <= 20) {
      return {
        tone: 'soon',
        text: `🔥 あと ${diffMin}分で しゅっぱつ！もうすぐ！`,
        sub: 'くつをはいて じゅんびしよう！',
      };
    }
    if (diffMin < 60) {
      return {
        tone: 'today',
        text: `⏰ あと ${diffMin}分で しゅっぱつ！`,
        sub: 'もちものを チェックしておこう',
      };
    }
    const hours = Math.floor(diffMin / 60);
    const mins = diffMin % 60;
    return {
      tone: 'today',
      text: `⏰ あと ${hours}時間${mins > 0 ? `${mins}分` : ''}で しゅっぱつ！`,
      sub: 'じかんに よゆうをもって じゅんびしよう',
    };
  }

  // 明日以降のカウントダウン
  const [ty, tm, td] = travelDate.split('-').map(Number);
  const targetDay = new Date(ty, tm - 1, td);
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((targetDay.getTime() - todayStart.getTime()) / 86400000);

  if (diffDays === 1) {
    return {
      tone: 'future',
      text: '📅 あしたの よてい',
      sub: 'きょうのうちに もちものを じゅんびしよう！',
    };
  }
  if (diffDays > 1) {
    return {
      tone: 'future',
      text: `📅 あと ${diffDays}日`,
      sub: 'たのしみだね！',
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
  onExitKidsMode,
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  // 1分ごとにカウントダウンを更新
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);

  const storageKey = `soccer_pickup_kids_checklist_v1_${activeEvent?.id || travelDate || 'default'}`;

  const [checkedIds, setCheckedIds] = useState(() => {
    try {
      const raw = safeGetItem(storageKey, null);
      return raw ? new Set(JSON.parse(raw)) : new Set();
    } catch {
      return new Set();
    }
  });

  // 予定や日付が変わったら該当キーのチェック状態を読み直す
  useEffect(() => {
    try {
      const raw = safeGetItem(storageKey, null);
      setCheckedIds(raw ? new Set(JSON.parse(raw)) : new Set());
    } catch {
      setCheckedIds(new Set());
    }
  }, [storageKey]);

  const toggleChecklistItem = (id) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      safeSetItem(storageKey, JSON.stringify(Array.from(next)));
      return next;
    });
  };

  const handleResetChecklist = () => {
    setCheckedIds(new Set());
    safeSetItem(storageKey, JSON.stringify([]));
  };

  const checkedCount = KIDS_CHECKLIST_ITEMS.filter((item) => checkedIds.has(item.id)).length;
  const allChecked = checkedCount === KIDS_CHECKLIST_ITEMS.length;

  const countdown = useMemo(
    () => getCountdownInfo(travelDate || getLocalTodayIso(), departureInfo, nowMs),
    [travelDate, departureInfo, nowMs]
  );

  const displayMeetingTime = meetingTime || activeEvent?.meetingTime || arrivalTime || '--:--';
  const displayArrivalTime = arrivalTime || displayMeetingTime;
  const displayVenue = destination || activeEvent?.venue || 'ばしょ未設定';
  const nearestStation = Array.isArray(nearbyStations) && nearbyStations.length > 0 ? nearbyStations[0] : null;

  return (
    <div className="space-y-4 pb-8">
      {/* 1. トップバー */}
      <div className="bg-white rounded-3xl p-3.5 shadow-sm border-2 border-emerald-200 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-9 h-9 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center text-lg shrink-0">
            👦
          </span>
          <div className="min-w-0">
            <div className="text-sm font-black text-emerald-950 truncate">
              こどもモード
            </div>
            <div className="text-[11px] font-bold text-emerald-700">
              かんたん表示
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onExitKidsMode}
          className="px-3.5 py-2 rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-800 text-xs font-black border border-slate-200 shrink-0 transition"
        >
          おとなモードへもどる
        </button>
      </div>

      {/* 2. 当日のライブカウントダウン */}
      {countdown && (
        <div
          role="status"
          className={`rounded-3xl p-4 shadow-md border-2 text-center space-y-1 ${
            countdown.tone === 'urgent'
              ? 'bg-gradient-to-r from-rose-600 to-orange-500 text-white border-rose-300'
              : countdown.tone === 'soon'
              ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white border-amber-300'
              : countdown.tone === 'today'
              ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white border-emerald-300'
              : 'bg-sky-50 text-sky-950 border-sky-200'
          }`}
        >
          <div className="text-xl font-black tracking-tight">{countdown.text}</div>
          <div
            className={`text-xs font-bold ${
              countdown.tone === 'future' ? 'text-sky-700' : 'text-white/90'
            }`}
          >
            {countdown.sub}
          </div>
        </div>
      )}

      {/* 3. 「⚽ つぎの よてい」カード */}
      <section className="bg-white rounded-3xl p-4 shadow-sm border-2 border-slate-200/90 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-black text-slate-900 flex items-center gap-1.5">
            <span>⚽</span>
            <span>つぎの よてい</span>
          </h2>
          {formattedDateLabel && (
            <span className="text-xs font-black bg-emerald-100 text-emerald-900 px-2.5 py-1 rounded-xl">
              {formattedDateLabel}
            </span>
          )}
        </div>

        {activeEvent ? (
          <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-3.5 space-y-1.5">
            <div className="text-base font-black text-slate-900 leading-snug">
              {activeEvent.title}
            </div>
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-800">
              <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="truncate">{displayVenue}</span>
            </div>
            <div className="flex items-center gap-3 text-xs font-extrabold text-slate-700 pt-0.5 flex-wrap">
              <span className="flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-emerald-600" />
                しゅうごう: <strong className="text-slate-950">{displayMeetingTime}</strong>
              </span>
              {activeEvent.kickoffTime && (
                <span>
                  はじまり: <strong className="text-slate-950">{activeEvent.kickoffTime}</strong>
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-1">
            <div className="text-sm font-black text-slate-800">{displayVenue}</div>
            <div className="text-xs font-bold text-slate-500">
              しゅうごう時間: {displayMeetingTime}
            </div>
          </div>
        )}

        {/* 複数予定がある場合の切替チップ */}
        {upcomingEvents.length > 1 && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-extrabold text-slate-500">
              ほかの よていを えらぶ（タップして切替）
            </div>
            <div
              className="flex items-center gap-2 overflow-x-auto pb-1"
              style={{ scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch' }}
            >
              {upcomingEvents.map((ev) => {
                const isSelected = activeEvent?.id === ev.id;
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => onSelectEvent?.(ev)}
                    className={`px-3.5 py-2.5 rounded-2xl text-left border-2 transition shrink-0 active:scale-95 ${
                      isSelected
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                        : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <div className={`text-[10px] font-black ${isSelected ? 'text-emerald-100' : 'text-slate-500'}`}>
                      {ev.dateLabel || ev.dateIso}
                    </div>
                    <div className="text-xs font-black whitespace-nowrap max-w-[160px] truncate">
                      {ev.title}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* 4. 「🏠 家を出る時間」ビッグカード */}
      <section
        className={`rounded-3xl p-5 shadow-lg text-white space-y-4 transition-colors ${
          isTrainMode
            ? 'bg-gradient-to-br from-indigo-900 via-indigo-800 to-slate-900'
            : 'bg-gradient-to-br from-emerald-800 via-emerald-700 to-teal-800'
        }`}
      >
        {/* 大きな2択ボタン */}
        <div className="grid grid-cols-2 gap-2 bg-black/20 p-1.5 rounded-2xl">
          <button
            type="button"
            onClick={() => onChangeTransportMode?.('car')}
            className={`py-3 px-3 rounded-xl font-black text-sm flex items-center justify-center gap-1.5 transition active:scale-95 ${
              !isTrainMode
                ? 'bg-white text-emerald-900 shadow-md'
                : 'text-white/80 hover:bg-white/10'
            }`}
          >
            <Car className="w-4 h-4" />
            <span>🚗 車で行く</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeTransportMode?.('train')}
            className={`py-3 px-3 rounded-xl font-black text-sm flex items-center justify-center gap-1.5 transition active:scale-95 ${
              isTrainMode
                ? 'bg-white text-indigo-900 shadow-md'
                : 'text-white/80 hover:bg-white/10'
            }`}
          >
            <Train className="w-4 h-4" />
            <span>🚃 電車で行く</span>
          </button>
        </div>

        {/* 家を出る時間メイン表示 */}
        {loading ? (
          <div className="py-6 flex flex-col items-center justify-center gap-2">
            <div className="w-8 h-8 border-4 border-white/80 border-t-transparent rounded-full animate-spin" />
            <div className="text-sm font-black text-white/90">じかんを けいさん中...</div>
          </div>
        ) : (
          <div className="text-center space-y-1">
            <div className="text-xs font-extrabold text-white/85">
              🏠 家を出る時間{estimatedMinutes ? `（いどう 約${estimatedMinutes}分）` : ''}
            </div>
            <div className="text-6xl font-black tracking-tight text-amber-300 drop-shadow-sm tabular-nums">
              {departureInfo?.formatted || '--:--'}
            </div>
            {departureInfo?.dayOffset < 0 && (
              <div className="text-xs font-black text-amber-200">※まえの日の よるに出発</div>
            )}
          </div>
        )}

        {/* タイムライン表示 */}
        <div className="bg-black/25 rounded-2xl p-3 flex items-center justify-between gap-1 text-center">
          <div className="flex-1 min-w-0">
            <div className="text-[10px] font-bold text-white/75">🏠 家を出る</div>
            <div className="text-sm font-black text-amber-300 tabular-nums">
              {departureInfo?.formatted || '--:--'}
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-white/60 shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="text-[10px] font-bold text-white/75">🏟️ つく</div>
            <div className="text-sm font-black text-white tabular-nums">
              {displayArrivalTime}
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-white/60 shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="text-[10px] font-bold text-white/75">⚽ しゅうごう</div>
            <div className="text-sm font-black text-emerald-200 tabular-nums">
              {displayMeetingTime}
            </div>
          </div>
        </div>

        {/* 電車モード時の最寄り駅 */}
        {isTrainMode && nearestStation && (
          <div className="bg-indigo-950/60 border border-indigo-400/40 rounded-2xl px-3.5 py-2.5 text-center text-xs font-black text-indigo-100">
            🚉 {nearestStation.name}（あるいて約{nearestStation.walkMinutes}分）
          </div>
        )}

        {/* 主役ボタン1つだけ */}
        {googleMapsUrl && (
          <a
            href={googleMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full bg-amber-400 hover:bg-amber-300 active:scale-[0.98] text-slate-950 font-black py-4 px-4 rounded-2xl shadow-md flex items-center justify-center gap-2 transition text-base"
          >
            <Navigation className="w-5 h-5 fill-slate-950" />
            <span>🗺️ 地図（ナビ）をひらく</span>
          </a>
        )}
      </section>

      {/* 5. 「🎒 もちものチェック」 */}
      <section className="bg-white rounded-3xl p-4 shadow-sm border-2 border-slate-200/90 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-black text-slate-900 flex items-center gap-1.5">
            <span>🎒</span>
            <span>もちものチェック</span>
          </h2>
          <div className="flex items-center gap-2">
            <span className="text-xs font-black text-emerald-800 bg-emerald-100 px-2.5 py-1 rounded-xl">
              {checkedCount} / {KIDS_CHECKLIST_ITEMS.length}
            </span>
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
        </div>

        {/* 全部チェック完了のお祝いバナー */}
        {allChecked && (
          <div
            role="status"
            className="bg-gradient-to-r from-amber-400 via-yellow-300 to-emerald-300 text-slate-950 rounded-2xl p-3.5 text-center font-black text-sm shadow-sm flex items-center justify-center gap-1.5"
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>🎉 じゅんび かんりょう！がんばってね！⚽✨</span>
          </div>
        )}

        <div className="space-y-2">
          {KIDS_CHECKLIST_ITEMS.map((item) => {
            const isChecked = checkedIds.has(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => toggleChecklistItem(item.id)}
                aria-pressed={isChecked}
                className={`w-full p-3.5 rounded-2xl border-2 flex items-center gap-3 text-left transition active:scale-[0.99] ${
                  isChecked
                    ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                    : 'bg-slate-50 border-slate-200 text-slate-900 hover:bg-white'
                }`}
              >
                {isChecked ? (
                  <CheckSquare className="w-6 h-6 text-emerald-600 shrink-0" />
                ) : (
                  <Square className="w-6 h-6 text-slate-400 shrink-0" />
                )}
                <span className="text-xl leading-none shrink-0" aria-hidden="true">
                  {item.emoji}
                </span>
                <span
                  className={`text-base font-black flex-1 ${
                    isChecked ? 'line-through text-emerald-700/70' : 'text-slate-900'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
