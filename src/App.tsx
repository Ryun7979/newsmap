import React, { useEffect, useState, useCallback, useRef } from 'react';
import { fetchLatestJapanNews, NewsItem } from './services/geminiService';
import { JapanMap } from './components/JapanMap';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Newspaper, 
  MapPin, 
  RefreshCw, 
  ExternalLink, 
  Clock, 
  Tag, 
  ChevronRight,
  TrendingUp,
  AlertCircle,
  Loader2,
  Volume2,
  VolumeX
} from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export default function App() {
  const [news, setNews] = useState<NewsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedNews, setSelectedNews] = useState<NewsItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isAutoPlaying, setIsAutoPlaying] = useState(false);
  const [isEarthquakeMode, setIsEarthquakeMode] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [isVoiceEnabled, setIsVoiceEnabled] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  const loadNews = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLatestJapanNews();
      if (data && data.length > 0) {
        setNews(data);
        setLastUpdated(new Date());
      } else {
        setError("ニュースの取得に失敗しました。再試行してください。");
      }
    } catch (err) {
      console.error(err);
      setError("エラーが発生しました。");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNews();
    
    // Periodic refresh every 5 minutes
    const refreshInterval = setInterval(() => {
      console.log("Auto-refreshing news...");
      loadNews();
    }, 300000); // 5 minutes

    return () => clearInterval(refreshInterval);
  }, [loadNews]);

  // Inactivity and Auto-play logic
  useEffect(() => {
    let inactivityTimer: NodeJS.Timeout;
    let autoPlayInterval: NodeJS.Timeout;
    const INACTIVITY_THRESHOLD = 15000; // 15 seconds
    const AUTOPLAY_INTERVAL = 8000; // 8 seconds per item

    const resetInactivityTimer = () => {
      if (isEarthquakeMode) return; // Do not start autoplay if in earthquake mode
      setIsAutoPlaying(false);
      clearTimeout(inactivityTimer);
      clearInterval(autoPlayInterval);
      inactivityTimer = setTimeout(() => {
        if (news.length > 0 && !isEarthquakeMode) {
          setIsAutoPlaying(true);
        }
      }, INACTIVITY_THRESHOLD);
    };

    window.addEventListener('mousemove', resetInactivityTimer);
    window.addEventListener('mousedown', resetInactivityTimer);
    window.addEventListener('keydown', resetInactivityTimer);
    window.addEventListener('touchstart', resetInactivityTimer);

    resetInactivityTimer();

    return () => {
      window.removeEventListener('mousemove', resetInactivityTimer);
      window.removeEventListener('mousedown', resetInactivityTimer);
      window.removeEventListener('keydown', resetInactivityTimer);
      window.removeEventListener('touchstart', resetInactivityTimer);
      clearTimeout(inactivityTimer);
      clearInterval(autoPlayInterval);
    };
  }, [news, isEarthquakeMode]);

  const goToNextNews = useCallback(() => {
    setSelectedNews(current => {
      if (!news || news.length === 0) return current;
      let currentIndex = news.findIndex(n => n.id === current?.id);
      if (currentIndex === -1) currentIndex = 0;
      return news[(currentIndex + 1) % news.length];
    });
  }, [news]);

  const autoPlayStateRef = useRef({ isAutoPlaying, isEarthquakeMode, goToNextNews, isVoiceEnabled });
  useEffect(() => {
    autoPlayStateRef.current = { isAutoPlaying, isEarthquakeMode, goToNextNews, isVoiceEnabled };
  }, [isAutoPlaying, isEarthquakeMode, goToNextNews, isVoiceEnabled]);

  // Autoplay Timer (Only when Voice is OFF)
  useEffect(() => {
    let autoPlayTimer: NodeJS.Timeout;
    if (isAutoPlaying && !isVoiceEnabled && news.length > 0 && !isEarthquakeMode) {
      autoPlayTimer = setTimeout(() => {
        goToNextNews();
      }, 8000);
    }
    return () => clearTimeout(autoPlayTimer);
  }, [isAutoPlaying, isVoiceEnabled, news.length, isEarthquakeMode, selectedNews, goToNextNews]);

  useEffect(() => {
    if (selectedNews && listRef.current) {
      const selectedElement = listRef.current.querySelector(`[data-news-id="${selectedNews.id}"]`);
      if (selectedElement) {
        selectedElement.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }
  }, [selectedNews]);

  // Earthquake mode timeout
  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (isEarthquakeMode) {
      timer = setTimeout(() => {
        setIsEarthquakeMode(false);
        // Dispatch mousemove to restart the inactivity timer
        window.dispatchEvent(new Event('mousemove'));
      }, 15000);
    }
    return () => clearTimeout(timer);
  }, [isEarthquakeMode]);

  const handlePinClick = (item: NewsItem) => {
    setIsEarthquakeMode(false);
    setSelectedNews(item);
    setIsAutoPlaying(false); // Stop autoplay on manual click
  };

  const handleEarthquakeDetected = useCallback((eq: any) => {
    setIsEarthquakeMode(true);
    setSelectedNews(null);
    setIsAutoPlaying(false);

    const { isVoiceEnabled } = autoPlayStateRef.current;
    if (isVoiceEnabled && 'speechSynthesis' in window && eq) {
      window.speechSynthesis.cancel();
      
      const date = new Date(eq.time);
      const timeStr = !isNaN(date.getTime()) 
        ? `${date.getHours()}時${date.getMinutes()}分ごろ、` 
        : '';
        
      const getScaleLabel = (scale: number) => {
        if (scale >= 70) return '7';
        if (scale >= 60) return '6強';
        if (scale >= 55) return '6弱';
        if (scale >= 50) return '5強';
        if (scale >= 45) return '5弱';
        if (scale >= 40) return '4';
        if (scale >= 30) return '3';
        if (scale >= 20) return '2';
        return '1';
      };

      const scaleLabel = getScaleLabel(eq.maxScale);
      const text = `地震速報。${timeStr}${eq.hypocenter.name}を震源とする地震がありました。最大震度は、${scaleLabel}です。`;
      
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'ja-JP';
      utterance.rate = 1.1;
      utterance.pitch = 0.9;
      window.speechSynthesis.speak(utterance);
    }
  }, []);

  // Voice Synthesis Effect
  useEffect(() => {
    if (!('speechSynthesis' in window)) return;

    let endTimeout: NodeJS.Timeout;

    if (isVoiceEnabled && selectedNews) {
      window.speechSynthesis.cancel(); // Stop any ongoing speech
      const text = `${selectedNews.title}。${selectedNews.description}`;
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'ja-JP';
      utterance.rate = 1.1; // Slightly faster for cyber feel
      utterance.pitch = 0.9; // Slightly lower pitch
      
      utterance.onend = () => {
        const { isAutoPlaying, isEarthquakeMode, goToNextNews } = autoPlayStateRef.current;
        if (isAutoPlaying && !isEarthquakeMode) {
          // Add a small delay after speaking before moving to next
          endTimeout = setTimeout(() => {
            goToNextNews();
          }, 1500);
        }
      };

      utterance.onerror = (e) => {
        console.error("Speech synthesis error", e);
        const { isAutoPlaying, isEarthquakeMode, goToNextNews } = autoPlayStateRef.current;
        if (isAutoPlaying && !isEarthquakeMode) {
          endTimeout = setTimeout(() => {
            goToNextNews();
          }, 8000); // Fallback to 8s timer
        }
      };

      window.speechSynthesis.speak(utterance);
    } else if (!isVoiceEnabled) {
      window.speechSynthesis.cancel();
    }

    return () => {
      window.speechSynthesis.cancel();
      clearTimeout(endTimeout);
    };
  }, [selectedNews, isVoiceEnabled]);

  return (
    <div className="min-h-screen bg-cyber-black text-slate-300 font-sans selection:bg-cyber-magenta/30">
      {/* Header */}
      <header className="sticky top-0 z-50 bg-cyber-black/80 backdrop-blur-md border-b border-cyber-cyan/30 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-cyber-cyan rounded-lg flex items-center justify-center shadow-[0_0_15px_rgba(0,243,255,0.5)]">
            <TrendingUp className="text-black w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-display font-bold tracking-wider text-cyber-cyan neon-text-cyan">Japan News Map</h1>
              {isAutoPlaying && (
                <span className="text-[8px] font-mono bg-cyber-magenta text-black px-1.5 py-0.5 rounded animate-pulse font-bold">
                  AUTO_PLAY_ACTIVE
                </span>
              )}
            </div>
            <p className="text-[10px] text-cyber-magenta font-mono uppercase tracking-[0.2em]">Cyber-Event Visualizer v1.0</p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <button
            onClick={() => setIsVoiceEnabled(!isVoiceEnabled)}
            className={`flex items-center gap-2 px-3 py-2 rounded-md border text-xs font-mono font-bold transition-all active:scale-95 ${
              isVoiceEnabled
                ? 'border-cyber-cyan text-cyber-cyan bg-cyber-cyan/10 shadow-[0_0_10px_rgba(0,243,255,0.2)]'
                : 'border-slate-700 text-slate-500 hover:border-slate-500 hover:text-slate-300'
            }`}
          >
            {isVoiceEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            {isVoiceEnabled ? 'VOICE_ON' : 'VOICE_OFF'}
          </button>
          <button 
            onClick={loadNews}
            disabled={loading}
            className="flex flex-col items-end gap-1"
          >
            <div className="flex items-center gap-2 px-4 py-2 bg-transparent border border-cyber-cyan/50 rounded-md text-xs font-mono font-bold text-cyber-cyan hover:bg-cyber-cyan/10 transition-all active:scale-95 disabled:opacity-50 shadow-[0_0_10px_rgba(0,243,255,0.2)]">
              <RefreshCw className={cn("w-4 h-4", loading && "animate-spin")} />
              {loading ? "SYNCING..." : "FETCH_LATEST_DATA"}
            </div>
            {lastUpdated && (
              <span className="text-[8px] font-mono text-slate-500 uppercase">
                Last Sync: {lastUpdated.toLocaleTimeString()}
              </span>
            )}
          </button>
        </div>
      </header>

      <main className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 h-[calc(100vh-88px)]">
        {/* Left Panel: News List */}
        <div className="lg:col-span-4 flex flex-col gap-4 overflow-hidden">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-display font-bold text-cyber-magenta uppercase tracking-widest flex items-center gap-2">
              <Newspaper className="w-4 h-4" />
              Live Feed
            </h2>
            <span className="text-[10px] font-mono border border-cyber-magenta/50 text-cyber-magenta px-2 py-0.5 rounded font-bold">
              {news.length} NODES
            </span>
          </div>

          <div ref={listRef} className="flex-1 overflow-y-auto pr-2 space-y-3 custom-scrollbar">
            <AnimatePresence mode="popLayout">
              {loading && news.length === 0 ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="bg-cyber-dark border border-cyber-cyan/10 p-4 rounded-lg animate-pulse space-y-3">
                    <div className="h-4 bg-slate-800 rounded w-3/4" />
                    <div className="h-3 bg-slate-800 rounded w-full" />
                    <div className="h-3 bg-slate-800 rounded w-1/2" />
                  </div>
                ))
              ) : error ? (
                <div className="flex flex-col items-center justify-center p-8 text-center bg-red-950/20 rounded-lg border border-red-500/30">
                  <AlertCircle className="w-12 h-12 text-red-500 mb-3" />
                  <p className="text-xs font-mono text-red-400">{error}</p>
                  <button 
                    onClick={loadNews}
                    className="mt-4 text-[10px] font-bold text-red-500 underline underline-offset-4 uppercase tracking-widest"
                  >
                    RETRY_CONNECTION
                  </button>
                </div>
              ) : (
                news.map((item) => (
                  <motion.div
                    key={item.id}
                    data-news-id={item.id}
                    layout
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    onClick={() => setSelectedNews(item)}
                    className={cn(
                      "group relative bg-cyber-dark border p-4 rounded-lg cursor-pointer transition-all hover:bg-cyber-cyan/5",
                      selectedNews?.id === item.id 
                        ? "border-cyber-cyan shadow-[0_0_15px_rgba(0,243,255,0.2)]" 
                        : "border-cyber-cyan/20 hover:border-cyber-cyan/50"
                    )}
                  >
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <div className="flex flex-wrap gap-1">
                        <span className="text-[9px] font-mono font-bold text-cyber-cyan border border-cyber-cyan/30 px-1.5 py-0.5 rounded uppercase tracking-wider">
                          {item.category}
                        </span>
                        {item.importance >= 8 && (
                          <span className="text-[9px] font-mono font-bold text-black bg-cyber-magenta px-1.5 py-0.5 rounded uppercase tracking-wider animate-pulse">
                            HOT
                          </span>
                        )}
                      </div>
                      <span className="text-[9px] font-mono text-slate-500 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {item.timestamp}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-100 leading-snug group-hover:text-cyber-cyan transition-colors mb-2">
                      {item.title}
                    </h3>
                    <div className="flex items-center gap-2 text-[10px] text-slate-500 font-mono">
                      <MapPin className="w-3 h-3 text-cyber-magenta" />
                      {item.location.name}
                    </div>
                  </motion.div>
                ))
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Right Panel: Map & Details */}
        <div className="lg:col-span-8 flex flex-col gap-6 overflow-hidden">
          <div className="flex-1 relative">
            <JapanMap 
              news={news} 
              onPinClick={handlePinClick} 
              selectedNewsId={selectedNews?.id} 
              onEarthquakeDetected={handleEarthquakeDetected}
            />
            
            {/* News Detail Overlay */}
            <AnimatePresence>
              {selectedNews && !isEarthquakeMode && (
                <motion.div
                  initial={{ opacity: 0, y: 20, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 20, scale: 0.95 }}
                  className="absolute bottom-4 left-4 right-4 lg:left-auto lg:top-4 lg:right-4 lg:bottom-auto lg:w-96 bg-cyber-black/90 backdrop-blur-xl border border-cyber-cyan/50 rounded-lg shadow-[0_0_30px_rgba(0,243,255,0.15)] p-6 z-10"
                >
                  <button 
                    onClick={() => setSelectedNews(null)}
                    className="absolute top-4 right-4 p-1 rounded-full hover:bg-cyber-cyan/10 text-cyber-cyan transition-colors"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>

                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono font-bold text-black bg-cyber-cyan px-2 py-0.5 rounded uppercase tracking-wider">
                          {selectedNews.category}
                        </span>
                        <span className="text-[10px] font-mono text-slate-500">
                          {selectedNews.timestamp}
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <TrendingUp className="w-3 h-3 text-cyber-magenta" />
                        <span className="text-[10px] font-mono text-cyber-magenta font-bold">
                          LVL_{selectedNews.importance}
                        </span>
                      </div>
                    </div>

                    <h2 className="text-lg font-display font-bold text-white leading-tight neon-text-cyan">
                      {selectedNews.title}
                    </h2>

                    <p className="text-xs text-slate-400 leading-relaxed font-mono">
                      {selectedNews.description}
                    </p>

                    <div className="pt-4 border-t border-cyber-cyan/20 space-y-3">
                      <div className="flex items-center gap-3 text-[11px] font-mono text-slate-400">
                        <MapPin className="w-4 h-4 text-cyber-magenta" />
                        <span>{selectedNews.location.name}</span>
                        <span className="text-[9px] text-slate-600">
                          [{selectedNews.location.lat.toFixed(4)}, {selectedNews.location.lng.toFixed(4)}]
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-[11px] font-mono text-slate-400">
                        <Tag className="w-4 h-4 text-cyber-cyan" />
                        <span>Source: {selectedNews.source}</span>
                      </div>
                    </div>

                    <a 
                      href={selectedNews.url} 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="flex items-center justify-center gap-2 w-full py-3 bg-cyber-cyan text-black rounded-md text-xs font-display font-bold hover:bg-cyber-cyan/80 transition-all active:scale-95 shadow-[0_0_15px_rgba(0,243,255,0.3)]"
                    >
                      <ExternalLink className="w-4 h-4" />
                      ACCESS_ARTICLE
                    </a>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </main>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 3px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: rgba(0, 243, 255, 0.05);
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(0, 243, 255, 0.3);
          border-radius: 10px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: rgba(0, 243, 255, 0.5);
        }
        @keyframes shake {
          0%, 100% { transform: translate(0, 0) rotate(0deg); }
          10%, 30%, 50%, 70%, 90% { transform: translate(-2px, -2px) rotate(-0.5deg); }
          20%, 40%, 60%, 80% { transform: translate(2px, 2px) rotate(0.5deg); }
        }
        .animate-shake {
          animation: shake 0.5s cubic-bezier(.36,.07,.19,.97) 4;
        }
      `}</style>
    </div>
  );
}
