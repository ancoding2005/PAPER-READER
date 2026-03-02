
import React, { useState, useEffect, useRef } from 'react';
import { Volume2, X, BookOpen, ExternalLink, Loader2, Book, AlertCircle, Info, Languages } from 'lucide-react';
import { DictEntry, DictionaryMap, PopupState } from '../types';

interface DictionaryPopupProps {
  state: PopupState;
  dictionary: DictionaryMap;
  onClose: () => void;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
}

const DictionaryPopup: React.FC<DictionaryPopupProps> = ({ state, dictionary, onClose, onMouseEnter, onMouseLeave }) => {
  const [activeTab, setActiveTab] = useState<'dict' | 'ref'>('dict');
  const [onlineEntry, setOnlineEntry] = useState<(DictEntry & { viTranslation?: string }) | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { word, visible, x, y, entry: localEntry } = state;

  useEffect(() => {
    if (!visible || !word) {
      setOnlineEntry(null);
      setIsLoading(false);
      setError(null);
      return;
    }

    if (localEntry) {
      setOnlineEntry(null);
      setError(null);
      return;
    }

    const fetchOnlineAndTranslate = async () => {
      setIsLoading(true);
      setError(null);
      
      let cleanWord = word.toLowerCase()
        .replace(/[.,!?;:()"'\[\]]/g, '')
        .replace(/'s$/, '')
        .trim();
      
      if (!cleanWord) {
        setIsLoading(false);
        return;
      }

      try {
        // 1. Fetch English Definitions
        const dictPromise = fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(cleanWord)}`);
        
        // 2. Fetch Vietnamese Translation (Google Translate API via gtx)
        const transPromise = fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=vi&dt=t&q=${encodeURIComponent(cleanWord)}`);

        const [dictRes, transRes] = await Promise.all([dictPromise, transPromise]);
        
        let dictJson = null;
        if (dictRes.ok) {
          dictJson = await dictRes.json();
        }

        let viTranslation = "";
        if (transRes.ok) {
          const transJson = await transRes.json();
          viTranslation = transJson?.[0]?.[0]?.[0] || "";
        }

        if (dictJson && Array.isArray(dictJson) && dictJson.length > 0) {
          const result = dictJson[0];
          const meanings = result.meanings.map((m: any) => 
            `(${m.partOfSpeech}) ${m.definitions[0].definition}`
          );
          
          // Fixed: matched the DictEntry structure after updating types.ts
          setOnlineEntry({
            word: result.word,
            type: result.meanings[0]?.partOfSpeech || 'n/a',
            pronunciationUK: result.phonetic || '',
            meanings: meanings.slice(0, 3),
            viTranslation: viTranslation
          });
        } else if (viTranslation) {
          // Fallback if only translation is found
          // Fixed: phonetics is now optional in DictEntry
          setOnlineEntry({
            word: cleanWord,
            type: 'từ vựng',
            meanings: [],
            viTranslation: viTranslation
          });
        } else {
          setOnlineEntry(null);
        }
      } catch (err) {
        console.warn("Dictionary lookup failed for:", cleanWord);
        setError(`Không tìm thấy định nghĩa cho "${cleanWord}"`);
        setOnlineEntry(null);
      } finally {
        setIsLoading(false);
      }
    };

    const timeoutId = setTimeout(fetchOnlineAndTranslate, 150); 
    return () => clearTimeout(timeoutId);
  }, [visible, word, localEntry]);

  if (!visible) return null;

  const playTTS = (text: string, lang: 'en-US' | 'en-GB' = 'en-US') => {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    window.speechSynthesis.speak(utterance);
  };

  const displayEntry = localEntry || onlineEntry;
  const isLocal = !!localEntry;

  // Positioning
  const popupWidth = 320;
  const popupHeight = 300;
  let top = y + 25;
  let left = x - 20;

  if (left + popupWidth > window.innerWidth) {
    left = window.innerWidth - popupWidth - 20;
  }
  if (top + popupHeight > window.innerHeight) {
    top = y - popupHeight - 25;
  }

  // Get display pronunciation: priority pronunciationUK, then phonetics.uk or us
  const displayPhonetic = displayEntry?.pronunciationUK || displayEntry?.phonetics?.uk || displayEntry?.phonetics?.us;

  return (
    <div 
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      style={{ 
        position: 'fixed',
        top: Math.max(10, top),
        left: Math.max(10, left),
        zIndex: 9999,
        pointerEvents: 'auto'
      }}
      className="w-80 bg-slate-900 border border-slate-700 shadow-[0_20px_60px_rgba(0,0,0,0.8)] rounded-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-950/40">
        <div className="flex items-center gap-2">
          <Book size={14} className={isLocal ? "text-emerald-400" : "text-blue-400"} />
          <span className={`text-[10px] font-bold uppercase tracking-widest ${isLocal ? "text-emerald-400" : "text-blue-400"}`}>
            {isLocal ? 'Từ điển Chuyên ngành' : 'Dịch Anh - Việt'}
          </span>
        </div>
        <button onClick={onClose} className="p-1.5 hover:bg-slate-800 rounded-full text-slate-500 transition-colors">
          <X size={16} />
        </button>
      </div>

      {/* Tabs */}
      <div className="flex px-4 border-b border-slate-800 bg-slate-900/50">
        <button 
          onClick={() => setActiveTab('dict')}
          className={`flex-1 py-2.5 text-[11px] font-bold uppercase tracking-wider transition-all border-b-2 ${activeTab === 'dict' ? 'text-blue-400 border-blue-400 bg-blue-400/5' : 'text-slate-500 border-transparent hover:text-slate-300'}`}
        >
          Nghĩa từ
        </button>
        <button 
          onClick={() => setActiveTab('ref')}
          className={`flex-1 py-2.5 text-[11px] font-bold uppercase tracking-wider transition-all border-b-2 ${activeTab === 'ref' ? 'text-blue-400 border-blue-400 bg-blue-400/5' : 'text-slate-500 border-transparent hover:text-slate-300'}`}
        >
          Tham khảo
        </button>
      </div>

      <div className="p-5 max-h-[340px] overflow-y-auto custom-scrollbar">
        {activeTab === 'dict' ? (
          isLoading ? (
            <div className="flex flex-col items-center justify-center py-10 space-y-4">
              <Loader2 size={28} className="text-blue-500 animate-spin" />
              <span className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">Đang tra cứu...</span>
            </div>
          ) : displayEntry ? (
            <div className="space-y-4">
              <div className="flex justify-between items-start">
                <div className="space-y-1">
                  <h3 className="text-2xl font-bold text-white tracking-tight">{displayEntry.word}</h3>
                  <div className="flex gap-2">
                    <span className="text-[10px] font-bold text-blue-400 bg-blue-400/10 px-2 py-0.5 rounded uppercase">
                      {displayEntry.type}
                    </span>
                    {isLocal && (
                      <span className="text-[10px] font-bold text-emerald-400 bg-emerald-400/10 px-2 py-0.5 rounded uppercase">
                        Gợi ý
                      </span>
                    )}
                  </div>
                </div>
                <button 
                  onClick={() => playTTS(displayEntry.word)}
                  className="p-2.5 bg-slate-800 hover:bg-blue-600 rounded-xl text-slate-300 hover:text-white transition-all shadow-lg active:scale-95"
                >
                  <Volume2 size={20} />
                </button>
              </div>

              {/* Phiên âm - fixed property access using updated interface */}
              {displayPhonetic && (
                <div className="text-sm font-mono text-slate-400 font-medium">
                  {displayPhonetic}
                </div>
              )}

              {/* Bản dịch Tiếng Việt */}
              {(onlineEntry?.viTranslation || (isLocal && displayEntry.meanings.length > 0)) && (
                <div className="bg-blue-500/10 border border-blue-500/20 p-3 rounded-xl">
                  <div className="mb-1" />

                  <p className="text-base font-semibold text-blue-50 leading-snug">
                    {onlineEntry?.viTranslation || (isLocal ? displayEntry.meanings[0] : "")}
                  </p>
                </div>
              )}

              {/* Nghĩa Tiếng Anh */}
              {displayEntry.meanings.length > (isLocal ? 1 : 0) && (
                <div className="space-y-2">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block px-1"></span>
                  <ul className="space-y-3">
                    {displayEntry.meanings.map((m, idx) => {
                      // Skip first meaning if local since we showed it as "Tiếng Việt"
                      if (isLocal && idx === 0) return null;
                      return (
                        <li key={idx} className="flex items-start gap-3 group">
                          <div className="mt-2 w-1.5 h-1.5 rounded-full bg-blue-500/60 group-hover:bg-blue-400 shrink-0 transition-colors" />
                          <span className="text-sm text-slate-200 leading-relaxed font-normal">{m}</span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <div className="py-8 flex flex-col items-center justify-center text-center space-y-4">
              <div className="p-4 bg-slate-800/50 rounded-full">
                <AlertCircle size={32} className="text-slate-600" />
              </div>
              <div className="space-y-2">
                <p className="text-slate-300 text-sm font-bold">Không tìm thấy định nghĩa</p>
                <p className="text-slate-500 text-[11px] leading-relaxed px-2 italic">
                  "{word}" có thể là từ viết tắt hoặc danh từ riêng. Hãy thử tab "Tham khảo".
                </p>
              </div>
            </div>
          )
        ) : (
          <div className="space-y-3">
             <div className="flex items-center gap-2 p-2 bg-blue-500/5 border border-blue-500/10 rounded-lg mb-4">
               <Info size={14} className="text-blue-400 shrink-0" />
               <p className="text-[10px] text-slate-400 font-medium leading-snug">
                 Nếu không tìm thấy từ trong kho dữ liệu, hãy sử dụng các liên kết sau:
               </p>
             </div>
             
             <div className="grid grid-cols-1 gap-2.5">
              <a href={`https://vdict.com/${encodeURIComponent(word || '')},1,0,0.html`} target="_blank" className="flex items-center justify-between p-3 bg-slate-800/40 hover:bg-slate-800 border border-slate-700/50 rounded-xl transition-all text-xs text-slate-200 font-medium group">
                VDict English-Viet <ExternalLink size={14} className="text-slate-500 group-hover:text-blue-400" />
              </a>
              <a href={`https://translate.google.com/?sl=en&tl=vi&text=${encodeURIComponent(word || '')}&op=translate`} target="_blank" className="flex items-center justify-between p-3 bg-slate-800/40 hover:bg-slate-800 border border-slate-700/50 rounded-xl transition-all text-xs text-slate-200 font-medium group">
                Google Translate <ExternalLink size={14} className="text-slate-500 group-hover:text-blue-400" />
              </a>
              <a href={`https://dictionary.cambridge.org/dictionary/english/${encodeURIComponent(word || '')}`} target="_blank" className="flex items-center justify-between p-3 bg-slate-800/40 hover:bg-slate-800 border border-slate-700/50 rounded-xl transition-all text-xs text-slate-200 font-medium group">
                Cambridge Dictionary <ExternalLink size={14} className="text-slate-500 group-hover:text-blue-400" />
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default DictionaryPopup;
