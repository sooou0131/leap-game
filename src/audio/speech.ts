let cachedEnVoice: SpeechSynthesisVoice | null = null;
let cachedJaVoice: SpeechSynthesisVoice | null = null;

function resolveVoices() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return;
  cachedEnVoice =
    voices.find((v) => v.lang === 'en-US') ??
    voices.find((v) => v.lang.startsWith('en')) ??
    null;
  cachedJaVoice =
    voices.find((v) => v.lang === 'ja-JP') ??
    voices.find((v) => v.lang.startsWith('ja')) ??
    null;
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  resolveVoices();
  window.speechSynthesis.addEventListener?.('voiceschanged', resolveVoices);
}

export function stopSpeech(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
}

export function speakEnglish(
  text: string,
  options?: { rate?: number; onEnd?: () => void }
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    options?.onEnd?.();
    return;
  }
  resolveVoices();
  const clean = text.replace(/～/g, '').replace(/\s+/g, ' ').trim();
  if (!clean) {
    options?.onEnd?.();
    return;
  }

  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(clean);
  utter.lang = 'en-US';
  if (cachedEnVoice) utter.voice = cachedEnVoice;
  utter.rate = options?.rate ?? 1.0;
  if (options?.onEnd) {
    utter.onend = () => options.onEnd?.();
    utter.onerror = () => options.onEnd?.();
  }
  window.speechSynthesis.speak(utter);
}

export function speakJapanese(
  text: string,
  options?: { rate?: number; onEnd?: () => void }
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    options?.onEnd?.();
    return;
  }
  resolveVoices();
  const clean = text
    .replace(/～/g, 'なに')
    .replace(/〈[^〉]*〉/g, '')
    .trim();
  if (!clean) {
    options?.onEnd?.();
    return;
  }

  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(clean);
  utter.lang = 'ja-JP';
  if (cachedJaVoice) utter.voice = cachedJaVoice;
  utter.rate = options?.rate ?? 1.08;
  if (options?.onEnd) {
    utter.onend = () => options.onEnd?.();
    utter.onerror = () => options.onEnd?.();
  }
  window.speechSynthesis.speak(utter);
}
