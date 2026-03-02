import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  FolderUp,
  Play,
  Pause,
  Languages,
  BookOpen,
  Zap,
  Trash2,
  Gauge,
  Image as ImageIcon,
  Menu,
  X,
  Keyboard,
  HelpCircle,
} from "lucide-react";
import katex from "katex";
import {
  ContentBlock,
  DictionaryMap,
  PopupState,
  WordToken,
  SentenceUnit,
  TextBlock,
  FigureBlock,
  HeadingBlock,
} from "./types";
import DictionaryPopup from "./components/DictionaryPopup";

// Regex chuẩn: Sửa lỗi \$\$...\$ thành \$\$...\$\$ để bắt đúng khối display math
const TOKEN_REGEX =
  /(\$\$[\s\S]*?\$\$|\$[^$]*?\$|\\\[[\s\S]*?\\\]|\\\(.*?\\\)|[a-zA-Z0-9À-ỹ][a-zA-Z0-9À-ỹ\-'./]*|\s+|.)/g;
const ABBREVIATIONS = [
  "Eq.",
  "Fig.",
  "e.g.",
  "i.e.",
  "vs.",
  "Ref.",
  "Refs.",
  "Vol.",
  "pp.",
  "al.",
  "St.",
  "Sec.",
  "Ch.",
];

const MathContent: React.FC<{ text: string; inline?: boolean }> = ({
  text,
  inline = true,
}) => {
  const containerRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!containerRef.current || !text) return;

    let formula = text;
    let displayMode = false;

    // Detect delimiters và bóc tách nội dung bên trong
    if (text.startsWith("$$")) {
      formula = text.slice(2, -2);
      displayMode = true;
    } else if (text.startsWith("$")) {
      formula = text.slice(1, -1);
    } else if (text.startsWith("\\[")) {
      formula = text.slice(2, -2);
      displayMode = true;
    } else if (text.startsWith("\\(")) {
      formula = text.slice(2, -2);
    }

    try {
      katex.render(formula, containerRef.current, {
        displayMode: displayMode || !inline,
        throwOnError: false,
        strict: false,
        trust: true,
        macros: {
          "\\S": "\\mathcal{S}",
          "\\gen": "f_{\\text{gen}}",
          "\\to": "\\rightarrow",
        },
      });
    } catch (err) {
      if (containerRef.current) containerRef.current.textContent = text;
    }
  }, [text, inline]);

  return (
    <span
      ref={containerRef}
      className="math-token inline align-baseline text-blue-400 font-medium"
    />
  );
};

const App: React.FC = () => {
  const [blocks, setBlocks] = useState<ContentBlock[]>([]);
  const [imagesMap, setImagesMap] = useState<Record<string, string>>({});
  const [dictionary, setDictionary] = useState<DictionaryMap>({});

  const [activeBlockId, setActiveBlockId] = useState<string | null>(null);
  const [activeSentenceId, setActiveSentenceId] = useState<string | null>(null);
  const [activeWordId, setActiveWordId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [popup, setPopup] = useState<PopupState>({
    visible: false,
    x: 0,
    y: 0,
  });
  const [folderName, setFolderName] = useState<string | null>(null);
  const [playbackRate, setPlaybackRate] = useState<number>(1.0);
  const [hoveredToken, setHoveredToken] = useState<WordToken | null>(null);
  const [isTranslateMode, setIsTranslateMode] = useState<boolean>(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(true);
  const [showHelpMenu, setShowHelpMenu] = useState<boolean>(false);

  const lastMousePos = useRef({ x: 0, y: 0 });
  const synth = useRef<SpeechSynthesis>(window.speechSynthesis);
  const wordRefs = useRef<Record<string, HTMLSpanElement | null>>({});
  const blockRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const pausedWordIdRef = useRef<string | null>(null);
  const currentWordIdRef = useRef<string | null>(null);

  const tokenize = useCallback(
    (text: string, prefixId: string, globalOffset: number = 0): WordToken[] => {
      const tokens: WordToken[] = [];
      let match;
      let currentOffset = 0;
      TOKEN_REGEX.lastIndex = 0;

      while ((match = TOKEN_REGEX.exec(text)) !== null) {
        const part = match[0];
        if (!part) continue;

        const isMath = part.startsWith("$") || part.startsWith("\\");
        const isWhitespace = /^\s+$/.test(part);
        const isWord = /[a-zA-Z0-9À-ỹ]/.test(part);

        tokens.push({
          id: `${prefixId}-w-${tokens.length}`,
          text: part,
          cleanText: isMath
            ? part
            : part.toLowerCase().replace(/[.,!?;:()"'\[\]]/g, ""),
          start: globalOffset + currentOffset,
          end: globalOffset + currentOffset + part.length,
          isMath,
          isWhitespace,
          isPunctuation: !isMath && !isWhitespace && !isWord,
        });
        currentOffset += part.length;
      }
      return tokens;
    },
    [],
  );

  const splitIntoSentences = useCallback((text: string): string[] => {
    // Tách câu cho cả tiếng Anh và tiếng Việt: sau dấu . ! ? và có thể có nhiều khoảng trắng, không phụ thuộc ký tự hoa
    const rawSplit = text.split(/(?<=[.!?])\s+/);
    const sentences: string[] = [];
    let buffer = "";

    for (let i = 0; i < rawSplit.length; i++) {
      const part = rawSplit[i];
      buffer += (buffer ? " " : "") + part;
      const isAbbreviation = ABBREVIATIONS.some((abbr) =>
        buffer.endsWith(abbr),
      );
      if (!isAbbreviation || i === rawSplit.length - 1) {
        sentences.push(buffer);
        buffer = "";
      }
    }
    return sentences.filter((s) => s.trim().length > 0);
  }, []);

  const handleFolderUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []) as File[];
    if (files.length === 0) return;

    const newImgMap: Record<string, string> = {};
    files.forEach((file) => {
      if (file.type.startsWith("image/")) {
        newImgMap[file.name] = URL.createObjectURL(file);
      }
    });
    setImagesMap((prev) => ({ ...prev, ...newImgMap }));

    const firstPath = files[0].webkitRelativePath;
    if (firstPath) setFolderName(firstPath.split("/")[0]);

    const mdFile = files.find((f) => f.name.endsWith(".md"));
    const jsonFile = files.find((f) => f.name.endsWith(".json"));

    if (jsonFile) {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const dictArray = JSON.parse(e.target?.result as string);
          const newDict: DictionaryMap = {};
          dictArray.forEach((entry: any) => {
            newDict[entry.word.toLowerCase()] = entry;
          });
          setDictionary((prev) => ({ ...prev, ...newDict }));
        } catch (err) {
          console.error("Dict parse error", err);
        }
      };
      reader.readAsText(jsonFile);
    }

    if (mdFile) {
      const reader = new FileReader();
      reader.onload = (e) => {
        const content = e.target?.result as string;
        parseMarkdownContent(content, newImgMap);
      };
      reader.readAsText(mdFile);
    }
    event.target.value = "";
  };

  const parseMarkdownContent = (
    content: string,
    currentImgMap: Record<string, string>,
  ) => {
    // Xóa hẳn dấu ** khỏi toàn bộ content
    const cleanedContent = content.replace(/\*\*([^*]+)\*\*/g, "$1");
    const textPart = cleanedContent.replace(/```json[\s\S]*?```/, "");
    const rawBlocks = textPart.split(/\n-{3,}\n|\n\*{3,}\n/g);

    const parsedBlocks: ContentBlock[] = rawBlocks
      .map((blockRaw, idx) => {
        const cleanBlock = blockRaw.trim();
        if (!cleanBlock) return null;
        const blockId = `block-${idx}`;

        // Check for heading (# Header, ## Header, ### Header)
        const headingMatch = cleanBlock.match(
          /^(#{1,3})\s+(.+?)(?:\n|$)([\s\S]*)/,
        );
        if (headingMatch) {
          const level = headingMatch[1].length;
          const headerLine = headingMatch[2].trim();
          const restContent = headingMatch[3].trim();

          // Try to extract EN and VN from header
          const enMatch = headerLine.match(/\[EN\]\s*(.+?)(?=\[VN\]|$)/);
          const vnMatch = headerLine.match(/\[VN\]\s*(.+?)$/);

          const enText = enMatch ? enMatch[1].trim() : headerLine;
          const vnText = vnMatch ? vnMatch[1].trim() : "";

          const headingBlock: HeadingBlock = {
            id: blockId,
            type: "HEADING",
            level,
            enText,
            vnText,
          };

          // If there's content after heading, need to parse it separately
          // For now, just return the heading
          return headingBlock;
        }

        const imgMatch = cleanBlock.match(/!\[REF:\s*(.*?)\]\((.*?)\)/);
        if (imgMatch) {
          const altText = imgMatch[1];
          const pathInMd = imgMatch[2];
          const fileName = pathInMd.split("/").pop() || "";
          const realSrc =
            currentImgMap[fileName] || imagesMap[fileName] || pathInMd;
          const enMatch = cleanBlock.match(/\[EN\]([\s\S]*?)(\[VN\]|$)/);
          const vnMatch = cleanBlock.match(/\[VN\]([\s\S]*?)$/);
          const enText = enMatch ? enMatch[1].trim() : altText;
          const vnText = vnMatch ? vnMatch[1].trim() : "";

          return {
            id: blockId,
            type: "FIGURE",
            src: realSrc,
            alt: altText,
            enCaption: {
              id: `${blockId}-cap`,
              enText,
              vnText,
              tokens: tokenize(enText, `${blockId}-caption`),
              vnTokens: tokenize(vnText, `${blockId}-vn-caption`),
            },
            vnCaption: vnText,
          } as FigureBlock;
        }

        const enMatch = cleanBlock.match(/\[EN\]([\s\S]*?)(?=\[VN\]|$)/);
        const vnMatch = cleanBlock.match(/\[VN\]([\s\S]*?)(?=\[EN\]|$)/);

        if (enMatch) {
          const enSentences = splitIntoSentences(enMatch[1].trim());
          const vnSentences = splitIntoSentences(vnMatch?.[1]?.trim() || "");

          const units: SentenceUnit[] = enSentences.map((en, sIdx) => {
            const sId = `${blockId}-s-${sIdx}`;
            const vn = vnSentences[sIdx] || "";
            const offset =
              enSentences.slice(0, sIdx).join(" ").length + (sIdx > 0 ? 1 : 0);

            return {
              id: sId,
              enText: en,
              vnText: vn,
              tokens: tokenize(en, sId, offset),
              vnTokens: tokenize(vn, `${sId}-vn`),
            };
          });
          return { id: blockId, type: "TEXT", sentences: units } as TextBlock;
        }
        return null;
      })
      .filter((b): b is ContentBlock => b !== null);

    setBlocks(parsedBlocks);
  };

  const stopTTS = useCallback(() => {
    synth.current.cancel();
    setIsPlaying(false);
    setActiveWordId(null);
    setActiveSentenceId(null);
  }, []);

  const clearAll = useCallback(() => {
    stopTTS();
    setBlocks([]);
    setDictionary({});
    setImagesMap({});
    setActiveBlockId(null);
    setFolderName(null);
  }, [stopTTS]);

  const showPopupForToken = useCallback(
    (token: WordToken, x: number, y: number) => {
      if (token.isMath || token.isWhitespace || token.isPunctuation) return;
      const entry = dictionary[token.cleanText];
      setPopup({ visible: true, word: token.text, x, y, entry });
      if (isPlaying) synth.current.pause();
    },
    [dictionary, isPlaying],
  );

  const playFromBlock = useCallback(
    (bIndex: number, sentenceId?: string, wordId?: string) => {
      if (bIndex >= blocks.length) {
        stopTTS();
        return;
      }
      const block = blocks[bIndex];
      setActiveBlockId(block.id);

      // Nếu là FIGURE block, scroll đến đó để hiển thị hình ảnh
      if (block.type === "FIGURE") {
        const blockEl = blockRefs.current[block.id];
        if (blockEl) {
          blockEl.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }

      let allTokens: WordToken[] = [];
      let fullText = "";

      if (block.type === "TEXT") {
        allTokens = block.sentences.flatMap((s) => s.tokens);
        fullText = block.sentences.map((s) => s.enText).join(" ");
      } else if (block.type === "FIGURE") {
        allTokens = block.enCaption.tokens;
        fullText = block.enCaption.enText;
      }

      let offsetAdjustment = 0;
      let textToSpeak = fullText;

      if (wordId) {
        const token = allTokens.find((t) => t.id === wordId);
        if (token) {
          textToSpeak = fullText.substring(token.start);
          offsetAdjustment = token.start;
        }
      } else if (sentenceId && block.type === "TEXT") {
        const sentence = block.sentences.find((s) => s.id === sentenceId);
        if (sentence && sentence.tokens.length > 0) {
          const firstToken = sentence.tokens[0];
          textToSpeak = fullText.substring(firstToken.start);
          offsetAdjustment = firstToken.start;
        }
      }

      // QUAN TRỌNG: Thay thế công thức bằng dấu phẩy + khoảng trắng để TTS delay một chút
      const sanitizedText = textToSpeak.replace(
        /(\$\$[\s\S]*?\$\$|\$[^$]*?\$|\\\[[\s\S]*?\\\]|\\\(.*?\\\))/g,
        (match) => {
          const len = match.length;
          if (len <= 2) return " ".repeat(len);
          // Thêm dấu phẩy ở đầu để TTS tạm dừng, rồi đệm spaces để giữ độ dài
          return ", " + " ".repeat(len - 2);
        },
      );

      const utterance = new SpeechSynthesisUtterance(sanitizedText);
      utterance.lang = "en-US";
      utterance.rate = playbackRate;

      utterance.onboundary = (event) => {
        if (event.name === "word") {
          const charIndex = event.charIndex + offsetAdjustment;
          const activeToken = allTokens.find(
            (t) => charIndex >= t.start && charIndex < t.end,
          );

          if (activeToken && !activeToken.isMath && !activeToken.isWhitespace) {
            currentWordIdRef.current = activeToken.id;
            if (block.type === "TEXT") {
              const sentence = block.sentences.find((s) =>
                s.tokens.some((t) => t.id === activeToken.id),
              );
              setActiveWordId((prev) => {
                if (prev !== activeToken.id) return activeToken.id;
                return prev;
              });
              if (sentence) {
                setActiveSentenceId((prev) => {
                  if (prev !== sentence.id) return sentence.id;
                  return prev;
                });
              }
              const el = wordRefs.current[activeToken.id];
              if (el) {
                el.scrollIntoView({
                  behavior: "auto",
                  block: "center",
                  inline: "nearest",
                });
              }
            } else {
              setActiveWordId((prev) => {
                if (prev !== activeToken.id) return activeToken.id;
                return prev;
              });
              setActiveSentenceId((prev) => {
                if (prev !== block.enCaption.id) return block.enCaption.id;
                return prev;
              });
            }
          }
        }
      };

      utterance.onend = () => {
        if (bIndex + 1 < blocks.length) playFromBlock(bIndex + 1);
        else stopTTS();
      };

      synth.current.cancel();
      synth.current.speak(utterance);
      setIsPlaying(true);
    },
    [blocks, stopTTS, playbackRate],
  );

  const togglePlayback = useCallback(() => {
    if (isPlaying) {
      synth.current.pause();
      setIsPlaying(false);
    } else {
      if (synth.current.paused) {
        synth.current.resume();
        setIsPlaying(true);
      } else {
        const currentIndex = blocks.findIndex((b) => b.id === activeBlockId);
        playFromBlock(currentIndex === -1 ? 0 : currentIndex);
      }
    }
  }, [isPlaying, activeBlockId, blocks, playFromBlock]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Bấm Escape để đóng help menu
      if (e.key === "Escape" && showHelpMenu) {
        setShowHelpMenu(false);
        return;
      }

      if (e.key === "Shift") {
        if (e.repeat) return;
        setIsTranslateMode(true);
        if (hoveredToken && !hoveredToken.isMath) {
          showPopupForToken(
            hoveredToken,
            lastMousePos.current.x,
            lastMousePos.current.y,
          );
        }
      }
      // Bấm M để toggle sidebar
      if (
        e.code === "KeyM" &&
        blocks.length > 0 &&
        blocks.some((b) => b.type === "HEADING")
      ) {
        if (
          e.target instanceof HTMLInputElement ||
          e.target instanceof HTMLTextAreaElement
        )
          return;
        e.preventDefault();
        setIsSidebarOpen((prev) => !prev);
      }

      // Bấm Space để pause/resume - dùng cancel() để dừng ngay lập tức
      if (e.code === "Space" && blocks.length > 0) {
        // Tránh trigger khi đang focus vào input
        if (
          e.target instanceof HTMLInputElement ||
          e.target instanceof HTMLTextAreaElement
        )
          return;
        e.preventDefault();

        // Xử lý trực tiếp để giảm delay
        if (synth.current.speaking || synth.current.pending) {
          // Dùng cancel() thay vì pause() để dừng ngay lập tức
          synth.current.cancel();
          pausedWordIdRef.current = currentWordIdRef.current;
          setIsPlaying(false);
        } else if (pausedWordIdRef.current) {
          // Resume từ vị trí đã lưu
          const currentBlockIndex = blocks.findIndex(
            (b) => b.id === activeBlockId,
          );
          const blockIndex = currentBlockIndex === -1 ? 0 : currentBlockIndex;
          const block = blocks[blockIndex];

          if (block) {
            // Tìm token để resume từ đó
            let allTokens: any[] = [];
            if (block.type === "TEXT") {
              allTokens = block.sentences.flatMap((s: any) => s.tokens);
            } else if (block.type === "FIGURE") {
              allTokens = block.enCaption.tokens;
            }

            const resumeToken = allTokens.find(
              (t: any) => t.id === pausedWordIdRef.current,
            );
            if (resumeToken) {
              // Tìm token tiếp theo để resume từ đó
              const tokenIndex = allTokens.indexOf(resumeToken);
              const nextToken =
                tokenIndex < allTokens.length - 1
                  ? allTokens[tokenIndex + 1]
                  : resumeToken;

              setActiveBlockId(block.id);
              playFromBlock(blockIndex, undefined, nextToken.id);
              pausedWordIdRef.current = null;
            } else {
              playFromBlock(blockIndex);
              pausedWordIdRef.current = null;
            }
          }
        } else {
          // Bắt đầu từ đầu
          const currentBlockIndex = blocks.findIndex(
            (b) => b.id === activeBlockId,
          );
          playFromBlock(currentBlockIndex === -1 ? 0 : currentBlockIndex);
        }
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Shift") setIsTranslateMode(false);
    };
    const handleMouseMove = (e: MouseEvent) => {
      lastMousePos.current = { x: e.clientX, y: e.clientY };
    };
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("mousemove", handleMouseMove);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("mousemove", handleMouseMove);
    };
  }, [hoveredToken, showPopupForToken, blocks, showHelpMenu]);

  const renderTokens = (
    tokens: WordToken[],
    isVN: boolean,
    sentenceId: string,
    blockIndex: number,
  ) => {
    return tokens.map((token) => {
      if (token.isMath) return <MathContent key={token.id} text={token.text} />;
      if (token.isWhitespace)
        return <React.Fragment key={token.id}>{token.text}</React.Fragment>;

      const isWord = /[a-zA-Z0-9À-ỹ]/.test(token.text);

      return (
        <span
          key={token.id}
          ref={
            !isVN
              ? (el) => {
                  wordRefs.current[token.id] = el;
                }
              : undefined
          }
          className={`inline transition-all duration-75 px-px rounded-sm
            ${!isVN && activeWordId === token.id ? "word-highlight" : ""}
            ${!isVN && isTranslateMode && hoveredToken?.id === token.id && isWord ? "bg-blue-600/30 text-white ring-1 ring-blue-400" : ""}
            ${!isVN && isWord ? "cursor-pointer hover:bg-slate-800" : ""}`}
          onMouseEnter={
            isWord && !isVN
              ? (e) => {
                  setHoveredToken(token);
                  if (isTranslateMode)
                    showPopupForToken(token, e.clientX, e.clientY);
                }
              : undefined
          }
          onMouseLeave={() => setHoveredToken(null)}
          onClick={
            isWord && !isVN
              ? (e) => {
                  e.stopPropagation();
                  playFromBlock(blockIndex, sentenceId, token.id);
                }
              : undefined
          }
        >
          {token.text}
        </span>
      );
    });
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-200 font-sans selection:bg-blue-500/30 selection:text-white">
      <header className="sticky top-0 z-50 bg-slate-900/90 backdrop-blur-md border-b border-slate-800 px-6 py-4 flex items-center justify-between shadow-lg">
        {/* Sidebar Toggle Button */}
        {blocks.length > 0 && blocks.some((b) => b.type === "HEADING") && (
          <button
            onClick={() => setIsSidebarOpen(!isSidebarOpen)}
            className="p-2 text-slate-400 hover:text-blue-400 hover:bg-blue-400/10 rounded-lg transition-all mr-4"
            title="Toggle Table of Contents"
          >
            {isSidebarOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        )}

        <div className="flex items-center space-x-4">
          <div className="bg-gradient-to-br from-blue-600 to-indigo-600 p-2.5 rounded-xl shadow-lg shadow-blue-500/20">
            <Languages size={24} className="text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white">
              Paper Reader AI
            </h1>
            <div className="flex items-center gap-3 mt-1">
              <span
                className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full flex items-center gap-1.5 border ${isTranslateMode ? "bg-blue-500/10 border-blue-500/50 text-blue-400" : "bg-slate-800 border-slate-700 text-slate-500"}`}
              >
                <Zap
                  size={10}
                  className={isTranslateMode ? "fill-current" : ""}
                />
                Shift: {isTranslateMode ? "ON" : "OFF"}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center space-x-4">
          {blocks.length > 0 && (
            <>
              <div className="flex items-center bg-slate-800/80 rounded-full p-1 pr-4 border border-slate-700/50 shadow-sm">
                <button
                  onClick={togglePlayback}
                  className={`w-10 h-10 flex items-center justify-center rounded-full transition-all text-white shadow-md active:scale-95 ${isPlaying ? "bg-amber-500 hover:bg-amber-400" : "bg-blue-600 hover:bg-blue-500"}`}
                >
                  {isPlaying ? (
                    <Pause size={18} fill="currentColor" />
                  ) : (
                    <Play size={18} className="ml-0.5" fill="currentColor" />
                  )}
                </button>
                <div className="ml-3 flex flex-col">
                  <span className="text-[9px] uppercase font-bold text-slate-500 tracking-widest">
                    Playback
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min="0.5"
                      max="2.0"
                      step="0.1"
                      value={2.5 - playbackRate}
                      onChange={(e) => {
                        const newRate = 2.5 - parseFloat(e.target.value);
                        setPlaybackRate(newRate);
                        // Nếu đang phát, apply tốc độ mới ngay lập tức
                        if (isPlaying && synth.current.speaking) {
                          const currentIndex = blocks.findIndex(
                            (b) => b.id === activeBlockId,
                          );
                          const currentSentence = activeSentenceId;
                          const currentWord = activeWordId;
                          // Restart từ vị trí hiện tại với tốc độ mới
                          playFromBlock(
                            currentIndex === -1 ? 0 : currentIndex,
                            currentSentence || undefined,
                            currentWord || undefined,
                          );
                        }
                      }}
                      className="w-16 h-1 accent-blue-500 bg-slate-600 rounded-lg appearance-none cursor-pointer"
                    />
                    <span className="text-xs font-mono font-bold text-blue-400">
                      {playbackRate.toFixed(1)}x
                    </span>
                  </div>
                </div>
              </div>
              <button
                onClick={clearAll}
                className="p-2.5 text-slate-400 hover:text-red-400 hover:bg-red-400/10 rounded-full transition-all"
                title="Clear all"
              >
                <Trash2 size={20} />
              </button>
            </>
          )}

          <label className="flex items-center space-x-2 bg-gradient-to-r from-blue-700 to-blue-600 hover:from-blue-600 hover:to-blue-500 text-white px-5 py-2.5 rounded-lg cursor-pointer transition-all active:scale-95 shadow-lg shadow-blue-900/20 group border border-blue-500/50">
            <FolderUp size={18} className="group-hover:animate-bounce" />
            <span className="text-sm font-semibold">
              {folderName || "Upload Folder"}
            </span>
            <input
              type="file"
              {...({ webkitdirectory: "", directory: "" } as any)}
              multiple
              className="hidden"
              onChange={handleFolderUpload}
            />
          </label>

          {/* Help Menu Button */}
          <div className="relative">
            <button
              onClick={() => setShowHelpMenu(!showHelpMenu)}
              className="p-2.5 text-slate-400 hover:text-blue-400 hover:bg-blue-400/10 rounded-full transition-all"
              title="Keyboard Shortcuts"
            >
              <Keyboard size={20} />
            </button>

            {showHelpMenu && (
              <>
                {/* Backdrop to close menu */}
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setShowHelpMenu(false)}
                />

                {/* Help Menu Dropdown */}
                <div className="absolute right-0 top-12 w-80 bg-slate-800/95 backdrop-blur-lg border border-slate-700 rounded-xl shadow-2xl z-50 overflow-hidden">
                  <div className="p-4 bg-gradient-to-r from-blue-600 to-indigo-600">
                    <div className="flex items-center gap-2 text-white">
                      <HelpCircle size={20} />
                      <h3 className="font-bold">Phím tắt & Tiện ích</h3>
                    </div>
                  </div>

                  <div className="p-4 space-y-3 max-h-96 overflow-y-auto">
                    {/* Keyboard Shortcuts */}
                    <div className="space-y-2">
                      <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                        Phím tắt
                      </h4>

                      <div className="flex items-center justify-between py-2 px-3 bg-slate-900/50 rounded-lg">
                        <span className="text-sm text-slate-300">
                          Tạm dừng/Phát
                        </span>
                        <kbd className="px-2 py-1 bg-slate-700 text-slate-200 rounded text-xs font-mono">
                          Space
                        </kbd>
                      </div>

                      <div className="flex items-center justify-between py-2 px-3 bg-slate-900/50 rounded-lg">
                        <span className="text-sm text-slate-300">
                          Bật/Tắt mục lục
                        </span>
                        <kbd className="px-2 py-1 bg-slate-700 text-slate-200 rounded text-xs font-mono">
                          M
                        </kbd>
                      </div>

                      <div className="flex items-center justify-between py-2 px-3 bg-slate-900/50 rounded-lg">
                        <span className="text-sm text-slate-300">
                          Dịch nhanh
                        </span>
                        <kbd className="px-2 py-1 bg-slate-700 text-slate-200 rounded text-xs font-mono">
                          Shift
                        </kbd>
                      </div>
                    </div>

                    {/* Features */}
                    <div className="space-y-2 pt-3 border-t border-slate-700">
                      <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                        Tính năng
                      </h4>

                      <div className="py-2 px-3 bg-slate-900/50 rounded-lg">
                        <div className="flex items-start gap-2">
                          <BookOpen
                            size={16}
                            className="text-blue-400 mt-0.5 flex-shrink-0"
                          />
                          <div>
                            <div className="text-sm font-medium text-slate-200">
                              Đọc song ngữ
                            </div>
                            <div className="text-xs text-slate-400 mt-0.5">
                              Hiển thị Anh-Việt đồng bộ
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="py-2 px-3 bg-slate-900/50 rounded-lg">
                        <div className="flex items-start gap-2">
                          <Zap
                            size={16}
                            className="text-amber-400 mt-0.5 flex-shrink-0"
                          />
                          <div>
                            <div className="text-sm font-medium text-slate-200">
                              Text-to-Speech
                            </div>
                            <div className="text-xs text-slate-400 mt-0.5">
                              Đọc tự động với highlight
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="py-2 px-3 bg-slate-900/50 rounded-lg">
                        <div className="flex items-start gap-2">
                          <Languages
                            size={16}
                            className="text-emerald-400 mt-0.5 flex-shrink-0"
                          />
                          <div>
                            <div className="text-sm font-medium text-slate-200">
                              Từ điển chuyên ngành
                            </div>
                            <div className="text-xs text-slate-400 mt-0.5">
                              Giữ Shift + hover để tra từ
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="py-2 px-3 bg-slate-900/50 rounded-lg">
                        <div className="flex items-start gap-2">
                          <Gauge
                            size={16}
                            className="text-purple-400 mt-0.5 flex-shrink-0"
                          />
                          <div>
                            <div className="text-sm font-medium text-slate-200">
                              Điều chỉnh tốc độ
                            </div>
                            <div className="text-xs text-slate-400 mt-0.5">
                              0.5x - 2.0x playback
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Sidebar */}
      {isSidebarOpen && blocks.length > 0 && (
        <div className="fixed left-0 top-20 bottom-0 w-72 bg-slate-900/95 backdrop-blur-lg border-r border-slate-800/50 shadow-2xl z-40 overflow-y-auto">
          <div className="p-4">
            <h3 className="text-sm font-bold text-slate-400 uppercase tracking-wider mb-4 flex items-center gap-2">
              <BookOpen size={16} />
              Mục lục
            </h3>
            <nav className="space-y-1">
              {blocks
                .filter((b) => b.type === "HEADING")
                .map((block) => {
                  const heading = block as HeadingBlock;
                  const indent = (heading.level - 1) * 16;
                  return (
                    <button
                      key={heading.id}
                      onClick={() => {
                        const el = blockRefs.current[heading.id];
                        if (el) {
                          el.scrollIntoView({
                            behavior: "smooth",
                            block: "start",
                          });
                        }
                      }}
                      className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-800/50 transition-colors group"
                      style={{ paddingLeft: `${12 + indent}px` }}
                    >
                      <div className="text-sm text-slate-300 group-hover:text-blue-400 transition-colors">
                        {heading.enText}
                      </div>
                      {heading.vnText && (
                        <div className="text-xs text-slate-500 mt-0.5">
                          {heading.vnText}
                        </div>
                      )}
                    </button>
                  );
                })}
            </nav>
          </div>
        </div>
      )}

      <main
        className={`flex-1 max-w-[1600px] mx-auto w-full p-6 md:p-10 space-y-8 transition-all duration-300 ${isSidebarOpen && blocks.length > 0 ? "ml-72" : ""}`}
      >
        {blocks.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-32 text-center space-y-8 opacity-60">
            <div className="w-32 h-32 bg-slate-900/50 border-2 border-dashed border-slate-700 rounded-3xl flex items-center justify-center">
              <BookOpen size={48} className="text-slate-600" />
            </div>
            <div>
              <h2 className="text-3xl font-bold text-slate-300">
                Sẵn sàng đọc bài báo
              </h2>
              <div className="text-slate-500 mt-2 max-w-md mx-auto flex flex-wrap justify-center items-center gap-1">
                Hỗ trợ công thức toán học
                <div className="px-1.5 py-0.5 bg-slate-800 rounded inline-flex items-center">
                  <MathContent text="$\mathcal{S}$" />
                </div>
                , tra từ điển chuyên ngành và đồng bộ bản dịch.
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {blocks.map((block, bIdx) => {
              if (block.type === "HEADING") {
                const heading = block as HeadingBlock;

                return (
                  <div
                    key={heading.id}
                    ref={(el) => {
                      blockRefs.current[heading.id] = el;
                    }}
                    className="py-6 border-b border-slate-800/30 scroll-mt-24"
                  >
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div>
                        {heading.level === 1 && (
                          <h1 className="text-4xl font-bold text-blue-300 mb-2">
                            {heading.enText}
                          </h1>
                        )}
                        {heading.level === 2 && (
                          <h2 className="text-3xl font-semibold text-blue-300 mb-2">
                            {heading.enText}
                          </h2>
                        )}
                        {heading.level === 3 && (
                          <h3 className="text-2xl font-semibold text-blue-300 mb-2">
                            {heading.enText}
                          </h3>
                        )}
                      </div>
                      {heading.vnText && (
                        <div>
                          {heading.level === 1 && (
                            <h1 className="text-4xl font-bold text-emerald-400 mb-2">
                              {heading.vnText}
                            </h1>
                          )}
                          {heading.level === 2 && (
                            <h2 className="text-3xl font-semibold text-emerald-400 mb-2">
                              {heading.vnText}
                            </h2>
                          )}
                          {heading.level === 3 && (
                            <h3 className="text-2xl font-semibold text-emerald-400 mb-2">
                              {heading.vnText}
                            </h3>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              }

              if (block.type === "FIGURE") {
                const isActive = activeBlockId === block.id;
                return (
                  <>
                    <div
                      key={block.id}
                      ref={(el) => {
                        blockRefs.current[block.id] = el;
                      }}
                      className={`flex flex-col gap-6 py-6 px-6 bg-slate-900/50 rounded-2xl border border-slate-800 shadow-2xl animate-in fade-in duration-700 transition-all duration-300 ${
                        isActive
                          ? "sticky top-28 z-40 bg-slate-950/95 backdrop-blur-sm"
                          : ""
                      }`}
                    >
                      <div className="flex justify-center relative overflow-hidden group">
                        {block.src ? (
                          <img
                            src={block.src}
                            alt={block.alt}
                            className="max-w-[70%] h-auto max-h-[420px] object-contain rounded shadow-lg transition-transform duration-500 group-hover:scale-[1.01]"
                          />
                        ) : (
                          <div className="h-64 w-full flex flex-col items-center justify-center text-slate-500 border-2 border-dashed border-slate-700 rounded">
                            <ImageIcon size={48} className="mb-2 opacity-50" />
                            <span>Image not found: {block.alt}</span>
                          </div>
                        )}
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-4 border-t border-slate-800/50">
                        <div
                          className={`text-sm font-serif italic text-slate-300 ${activeSentenceId === block.enCaption.id ? "sentence-highlight p-2" : "p-2"}`}
                        >
                          <span className="font-bold text-blue-400 not-italic mr-2">
                            Figure:
                          </span>
                          {renderTokens(
                            block.enCaption.tokens,
                            false,
                            block.enCaption.id,
                            bIdx,
                          )}
                        </div>
                        <div
                          className={`text-sm font-sans italic text-slate-500 border-l border-slate-800 pl-6 ${activeSentenceId === block.enCaption.id ? "vn-sentence-active p-2" : "p-2"}`}
                        >
                          <span className="font-bold text-emerald-500 not-italic mr-2">
                            Hình:
                          </span>
                          {renderTokens(
                            block.enCaption.vnTokens,
                            true,
                            block.enCaption.id,
                            bIdx,
                          )}
                        </div>
                      </div>
                    </div>
                    {/* Spacer để đẩy nội dung xuống khi figure đang sticky */}
                    {isActive && <div className="h-[500px]"></div>}
                  </>
                );
              }

              if (block.type === "TEXT") {
                return (
                  <div
                    key={block.id}
                    className="grid grid-cols-1 md:grid-cols-2 gap-12 border-b border-slate-800/30 pb-12 last:border-0"
                  >
                    <div className="space-y-4">
                      {block.sentences.map((s) => (
                        <div
                          key={s.id}
                          className={`p-3 -mx-3 rounded-lg border border-transparent transition-all duration-300 ${activeSentenceId === s.id ? "sentence-highlight" : "hover:bg-slate-900/30"}`}
                        >
                          <div className="text-lg leading-relaxed text-slate-300 font-serif whitespace-pre-wrap">
                            {renderTokens(s.tokens, false, s.id, bIdx)}
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="space-y-4">
                      {block.sentences.map((s) => (
                        <div
                          key={`vn-${s.id}`}
                          className={`p-3 -mx-3 rounded-lg border border-transparent transition-all duration-500 ${activeSentenceId === s.id ? "vn-sentence-active" : "opacity-40"}`}
                        >
                          <div className="text-lg leading-relaxed font-sans whitespace-pre-wrap">
                            {renderTokens(s.vnTokens, true, s.id, bIdx)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              }
              return null;
            })}
          </div>
        )}
      </main>

      <DictionaryPopup
        state={popup}
        dictionary={dictionary}
        onClose={() => setPopup((prev) => ({ ...prev, visible: false }))}
        onMouseEnter={() => {}}
        onMouseLeave={() => setPopup((prev) => ({ ...prev, visible: false }))}
      />
    </div>
  );
};

export default App;
