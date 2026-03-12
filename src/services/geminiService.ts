import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

export interface NewsItem {
  id: string;
  title: string;
  description: string;
  location: {
    name: string;
    lat: number;
    lng: number;
  };
  source: string;
  url: string;
  category: string;
  timestamp: string;
  importance: number; // 1 to 10
}

export async function fetchLatestJapanNews(): Promise<NewsItem[]> {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: "日本および海外の最新ニュース（速報・RSSフィードなどから得られる最新情報）を20〜30件取得してください。特に以下の分野に注力してください：\n1. サブカルチャー（マンガ、アニメ、ゲーム、VTuberなど）\n2. テック（AI、ゲーム開発、アプリケーション開発、ITトレンド、スタートアップなど）\n3. 海外のエンタメニュース（映画、音楽、セレブなど）\n海外のニュースについては、内容を短く要約し、日本語に翻訳してください。\n各ニュースについて、タイトル、概要、発生場所（国・都市名）、その場所の緯度・経度、ソース（メディア名）、URL、カテゴリー、タイムスタンプ、そしてそのニュースの注目度（1〜10の数値）を含めてください。JSON形式で返してください。",
      config: {
        tools: [{ googleSearch: {} }],
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              location: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  lat: { type: Type.NUMBER },
                  lng: { type: Type.NUMBER },
                },
                required: ["name", "lat", "lng"],
              },
              source: { type: Type.STRING },
              url: { type: Type.STRING },
              category: { type: Type.STRING },
              timestamp: { type: Type.STRING },
              importance: { type: Type.INTEGER, description: "Importance score from 1 to 10" },
            },
            required: ["id", "title", "description", "location", "source", "url", "category", "timestamp", "importance"],
          },
        },
      },
    });

    const text = response.text;
    if (!text) return [];
    
    return JSON.parse(text);
  } catch (error) {
    console.error("Error fetching news:", error);
    return [];
  }
}
