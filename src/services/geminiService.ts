export interface FoodQualityResult {
  isEdible: boolean;
  qualityScore: number;
  analysis: string;
  foodType: string;
}

export async function analyzeFoodQuality(base64Image: string): Promise<FoodQualityResult> {
  console.log("[GeminiService] Starting food analysis request...");
  try {
    console.log(`[GeminiService] Sending POST to /api/analyze-food...`);
    const response = await fetch("/api/analyze-food", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ image: base64Image }),
    });

    if (response.status === 404 || response.status === 405) {
      console.error(`[GeminiService] Critical Routing Error: ${response.status}`);
      throw new Error(`Connection Error (${response.status}): The AI server route is currently unreachable. Please verify that your server is running and GEMINI_API_KEY is set.`);
    }

    if (!response.ok) {
      const contentType = response.headers.get("content-type");
      if (contentType && contentType.includes("application/json")) {
        const errorData = await response.json();
        if (errorData.isKeyInvalid) {
          throw new Error("AI Key Error: The Gemini API key is not valid. Please update it in Settings > Secrets.");
        }
        throw new Error(errorData.error || "AI Analysis failed on server");
      } else {
        const text = await response.text();
        console.error("[GeminiService] Server error response:", text.substring(0, 200));
        throw new Error("Server Error: The API returned an unexpected response (HTML). Please refresh and try again.");
      }
    }

    const contentType = response.headers.get("content-type");
    if (!contentType || !contentType.includes("application/json")) {
      const text = await response.text();
      console.error("[GeminiService] Non-JSON response received:", text.substring(0, 200));
      throw new Error("API Error: The server returned an invalid format. Please try again.");
    }

    const data = await response.json();
    return data as FoodQualityResult;
  } catch (err: any) {
    console.error("[GeminiService] AI Analysis Error:", err);
    throw err;
  }
}
