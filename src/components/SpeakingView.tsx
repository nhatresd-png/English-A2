import { useState } from 'react';
import { ChevronDown, ChevronUp, Languages, Lightbulb, Mic, Volume2, ZoomIn } from 'lucide-react';
import {
  SPEAKING_PART1_POSTER,
  SPEAKING_PART1_TOPICS,
  SPEAKING_PART2_ALL_PAIRS,
} from '../data/speakingBank';
import type { SpeakingEngineConfig } from '../services/config';
import { speakExaminerText, unlockAudioForMobile } from '../services/voiceEngine';
import { SpeakingLiveArena } from './SpeakingLiveArena';

interface SpeakingViewProps {
  config: SpeakingEngineConfig;
  onUpdateConfig: (next: SpeakingEngineConfig) => void;
  onOpenSettings: () => void;
}

type SubTab = 'live' | 'part2' | 'part1';

export function SpeakingView({ config, onUpdateConfig, onOpenSettings }: SpeakingViewProps) {
  const [subTab, setSubTab] = useState<SubTab>('live');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [showViSubTab, setShowViSubTab] = useState(true);
  const [zoomImg, setZoomImg] = useState<string | null>(null);

  const toggle = (k: string) => setOpen((p) => ({ ...p, [k]: !p[k] }));
  const say = (t: string) => {
    unlockAudioForMobile();
    void speakExaminerText(t, config).catch(() => undefined);
  };

  const tabs: { id: SubTab; label: string }[] = [
    { id: 'live', label: 'Thi nói với AI' },
    { id: 'part2', label: '8 Cặp thẻ Part 2' },
    { id: 'part1', label: '20 Câu mẫu Part 1' },
  ];

  return (
    <div className="space-y-4">
      {/* Compact Header & Sub-Navigation */}
      <div className="tactile-card p-3.5 sm:p-4 border-violet-400 dark:border-violet-700 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-600 to-fuchsia-600 border-2 border-violet-900 text-white flex items-center justify-center shadow-xs">
            <Mic className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
              Luyện Nói A2 (Speaking • AI Lip-Sync)
            </h2>
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Giám khảo 3D nhép môi trực tiếp •{' '}
              <span className="font-extrabold text-violet-700 dark:text-violet-300">
                AI chỉ gợi ý, quyết định là của ný !!
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {subTab !== 'live' && (
            <button
              type="button"
              onClick={() => setShowViSubTab((v) => !v)}
              className={`px-3 py-1.5 rounded-xl border-2 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer ${
                showViSubTab
                  ? 'bg-indigo-600 text-white border-indigo-900'
                  : 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600'
              }`}
            >
              <Languages className="w-3.5 h-3.5" />
              {showViSubTab ? 'Đang hiện Dịch Việt' : 'Hiện Dịch Việt'}
            </button>
          )}

          <div className="inline-flex rounded-xl border-2 border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 p-1 gap-1">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                  subTab === t.id
                    ? 'bg-violet-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {subTab === 'live' && (
        <SpeakingLiveArena config={config} onUpdateConfig={onUpdateConfig} onOpenSettings={onOpenSettings} />
      )}

      {subTab === 'part2' && (
        <div className="space-y-5">
          {SPEAKING_PART2_ALL_PAIRS.map((pair) => (
            <div key={pair.id} className="tactile-card p-4 sm:p-5 border-violet-300 dark:border-violet-800 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="inline-block rounded-md bg-violet-100 dark:bg-violet-950/70 text-violet-800 dark:text-violet-200 px-2.5 py-0.5 text-[11px] font-extrabold mb-1">
                    Bộ đề {pair.testGroup} • Thẻ {pair.infoCardCode} (Thông tin) &amp; Thẻ {pair.promptCardCode} (Gợi ý hỏi)
                  </span>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">{pair.topicVi}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setZoomImg(pair.pairImage)}
                  className="tactile-btn px-2.5 py-1.5 rounded-xl border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-200"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                  Phóng to thẻ
                </button>
              </div>

              <img
                src={pair.pairImage}
                alt={`Cards ${pair.infoCardCode} and ${pair.promptCardCode}`}
                loading="lazy"
                className="w-full h-auto rounded-2xl border-2 border-slate-200 dark:border-slate-700 bg-white"
              />

              {/* Translated Info Card Box */}
              {showViSubTab && (
                <div className="rounded-xl border-2 border-indigo-200 dark:border-indigo-800 bg-indigo-50/60 dark:bg-slate-900/80 p-3 text-xs space-y-1">
                  <div className="font-black text-indigo-900 dark:text-indigo-200">
                    🇻🇳 Dịch nội dung Thẻ {pair.infoCardCode} — {pair.infoTitleVi}:
                  </div>
                  <div className="grid sm:grid-cols-2 gap-x-4 gap-y-1 text-[11.5px] font-semibold text-slate-700 dark:text-slate-200">
                    {pair.infoLinesVi.map((lv, idx) => (
                      <div key={idx}>• {lv}</div>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                {pair.qaList.map((qa, i) => {
                  const k = `${pair.id}-${i}`;
                  return (
                    <div key={k} className="rounded-xl border-2 border-slate-200 dark:border-slate-700 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => toggle(k)}
                        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60"
                      >
                        <div className="min-w-0">
                          <span className="font-mono-num text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                            #{i + 1}. ♦ {qa.promptBullet}
                          </span>
                          {showViSubTab && (
                            <span className="ml-2 text-xs font-semibold text-indigo-600 dark:text-indigo-300">
                              ({qa.promptVi})
                            </span>
                          )}
                        </div>
                        {open[k] ? (
                          <ChevronUp className="w-4 h-4 text-violet-600 shrink-0" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                      </button>
                      {open[k] && (
                        <div className="animate-reveal px-3.5 pb-3.5 pt-2.5 space-y-2.5 border-t-2 border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900">
                          <div className="grid md:grid-cols-2 gap-2.5">
                            <div className="rounded-xl border-2 border-amber-300 bg-amber-50/80 dark:bg-amber-950/30 dark:border-amber-800 p-3 space-y-1">
                              <div className="text-[10px] font-black uppercase text-amber-800 dark:text-amber-300">
                                Câu đặt câu hỏi (Thẻ {pair.promptCardCode})
                              </div>
                              <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                                {qa.questionEn}
                              </p>
                              {showViSubTab && (
                                <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                                  🇻🇳 {qa.questionVi}
                                </p>
                              )}
                            </div>

                            <div className="rounded-xl border-2 border-emerald-300 bg-emerald-50/80 dark:bg-emerald-950/30 dark:border-emerald-800 p-3 space-y-1">
                              <div className="text-[10px] font-black uppercase text-emerald-800 dark:text-emerald-300">
                                Câu trả lời chuẩn (Thẻ {pair.infoCardCode})
                              </div>
                              <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                                {qa.answerEn}
                              </p>
                              {showViSubTab && (
                                <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                                  🇻🇳 {qa.answerVi}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                            <span className="flex items-center gap-1.5 font-semibold">
                              <Lightbulb className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                              {qa.tipVi}
                            </span>
                            <button
                              type="button"
                              onClick={() => say(`${qa.questionEn} ... ${qa.answerEn}`)}
                              className="tactile-btn shrink-0 px-3 py-1 rounded-lg bg-indigo-600 text-white border-indigo-900 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                              Nghe Hỏi–Đáp
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {subTab === 'part1' && (
        <div className="space-y-4">
          <div className="tactile-card p-3">
            <img
              src={SPEAKING_PART1_POSTER}
              alt="Speaking Part 1 topics"
              className="w-full h-auto rounded-xl"
              loading="lazy"
            />
          </div>
          {SPEAKING_PART1_TOPICS.map((topic) => (
            <div key={topic.id} className="tactile-card p-4 border-indigo-300 dark:border-indigo-800 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                  {topic.titleVi}{' '}
                  <span className="text-xs font-bold text-slate-500 dark:text-slate-400">({topic.titleEn})</span>
                </h3>
              </div>
              {topic.questions.map((q) => {
                const k = q.id;
                return (
                  <div key={k} className="rounded-xl border-2 border-slate-200 dark:border-slate-700 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => toggle(k)}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60"
                    >
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                          <span className="font-mono-num text-violet-600 font-black mr-1.5">{q.number}.</span>
                          {q.questionEn}
                        </div>
                        {showViSubTab && (
                          <div className="text-xs font-semibold text-indigo-600 dark:text-indigo-300 mt-0.5">
                            🇻🇳 {q.questionVi}
                          </div>
                        )}
                      </div>
                      {open[k] ? (
                        <ChevronUp className="w-4 h-4 shrink-0 text-violet-600" />
                      ) : (
                        <ChevronDown className="w-4 h-4 shrink-0 text-slate-400" />
                      )}
                    </button>
                    {open[k] && (
                      <div className="animate-reveal px-3.5 pb-3.5 pt-2.5 space-y-2 border-t-2 border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900 text-xs sm:text-sm">
                        <div className="flex items-start justify-between gap-2 rounded-xl border-2 border-emerald-300 bg-emerald-50/80 dark:bg-emerald-950/30 dark:border-emerald-800 p-3">
                          <div className="space-y-1">
                            <p className="font-extrabold text-slate-900 dark:text-white">“{q.sampleAnswerEn}”</p>
                            <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                              🇻🇳 {q.sampleVi}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => say(q.sampleAnswerEn)}
                            className="tactile-btn shrink-0 px-3 py-1 rounded-lg bg-emerald-600 text-white border-emerald-900 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                            Nghe
                          </button>
                        </div>
                        <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">💡 {q.tipVi}</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}

      {zoomImg && (
        <button
          type="button"
          onClick={() => setZoomImg(null)}
          className="fixed inset-0 z-[70] bg-slate-950/80 p-4 flex items-center justify-center cursor-zoom-out"
        >
          <img src={zoomImg} alt="Zoomed speaking card" className="max-h-full max-w-full rounded-2xl bg-white" />
        </button>
      )}
    </div>
  );
}
