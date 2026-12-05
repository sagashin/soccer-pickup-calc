import React, { useEffect } from 'react';
import { X, Cloud, Sparkles, RotateCcw, Smile, ChevronRight, Settings } from 'lucide-react';

export default function SettingsDrawerModal({
  isOpen,
  onClose,
  familyId,
  gmapsApiKey,
  loading,
  onOpenFamilyCloud,
  onOpenGmaps,
  onRecalculate,
  onToggleKidsMode,
}) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="bg-white rounded-t-3xl sm:rounded-3xl max-w-md w-full p-5 pb-7 sm:pb-5 shadow-2xl border border-slate-200 space-y-4">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <h3
            id="settings-modal-title"
            className="text-base font-black text-slate-900 flex items-center gap-2"
          >
            <Settings className="w-4 h-4 text-emerald-600" />
            <span>設定・メニュー</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="設定を閉じる"
            className="w-8 h-8 rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-500 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2.5">
          {/* 👦 こどもモード（かんたん表示） */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onToggleKidsMode();
            }}
            className="w-full bg-amber-50 hover:bg-amber-100/80 active:scale-[0.99] border border-amber-200 rounded-2xl p-3.5 flex items-center justify-between gap-3 text-left transition"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-amber-400/30 text-amber-800 flex items-center justify-center shrink-0">
                <Smile className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-black text-slate-900">
                  ⚽ 選手モード（3ステップかんたん表示）
                </div>
                <div className="text-[11px] font-bold text-slate-600 truncate">
                  画像アップ → 予定登録 → 出発時間確認のシンプル画面
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-amber-700 shrink-0" />
          </button>

          {/* ☁️ 家族クラウド同期 */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenFamilyCloud();
            }}
            className="w-full bg-slate-50 hover:bg-slate-100 active:scale-[0.99] border border-slate-200 rounded-2xl p-3.5 flex items-center justify-between gap-3 text-left transition"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center shrink-0">
                <Cloud className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-black text-slate-900 flex items-center gap-2 flex-wrap">
                  <span>☁️ 家族クラウド同期</span>
                  {familyId ? (
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-teal-600 text-white">
                      連携中 ({familyId})
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-600">
                      未設定
                    </span>
                  )}
                </div>
                <div className="text-[11px] font-bold text-slate-500 truncate">
                  家族のスマホと日程・チームノートを自動同期
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          {/* ✨ Googleマップ連動設定 */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenGmaps();
            }}
            className="w-full bg-slate-50 hover:bg-slate-100 active:scale-[0.99] border border-slate-200 rounded-2xl p-3.5 flex items-center justify-between gap-3 text-left transition"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-black text-slate-900 flex items-center gap-2 flex-wrap">
                  <span>✨ Googleマップ連動設定</span>
                  {gmapsApiKey ? (
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-blue-600 text-white">
                      設定済み
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-600">
                      未設定
                    </span>
                  )}
                </div>
                <div className="text-[11px] font-bold text-slate-500 truncate">
                  渋滞予測・電車ダイヤのリアルタイム取得
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          {/* 🔄 ルートを再計算する */}
          <button
            type="button"
            disabled={loading}
            onClick={() => {
              onClose();
              onRecalculate();
            }}
            className="w-full bg-slate-50 hover:bg-slate-100 active:scale-[0.99] disabled:opacity-60 border border-slate-200 rounded-2xl p-3.5 flex items-center justify-between gap-3 text-left transition"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <RotateCcw className={`w-5 h-5 ${loading ? 'animate-spin' : ''}`} />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-black text-slate-900">
                  🔄 ルートを再計算する
                </div>
                <div className="text-[11px] font-bold text-slate-500 truncate">
                  最新の所要時間と家を出る時間を更新
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        </div>
      </div>
    </div>
  );
}
