import express from "express";
import path from "path";
import twilio from "twilio";
import dotenv from "dotenv";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
import fs from "fs";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

// 1. Body Parsing Middlewares
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));

// Error handler for body-parser
app.use((err: any, req: any, res: any, next: any) => {
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: "Image is too large." });
  }
  next(err);
});

// 2. Logging Middleware
app.use((req, res, next) => {
  if (req.url.startsWith("/api")) {
    console.log(`[API Request] ${req.method} ${req.url}`);
  }
  next();
});

// 3. API Routes
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", mode: process.env.NODE_ENV });
});

// Robust OTP Handlers
app.post(["/api/send-otp", "/api/send-otp/"], async (req, res) => {
  const { phone } = req.body;
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const twilioPhone = process.env.TWILIO_PHONE_NUMBER;
  const demoCode = "123456"; 
  
  if (accountSid && authToken && twilioPhone) {
    try {
      const client = twilio(accountSid, authToken);
      await client.messages.create({
        body: `Your SafeBite verification code is: ${demoCode}`,
        from: twilioPhone.trim(),
        to: phone.trim()
      });
      return res.json({ success: true });
    } catch (err: any) {
      console.error("[Twilio Error]", err.message);
      return res.status(500).json({ error: err.message });
    }
  }
  res.json({ success: true, simulator: true });
});

app.post(["/api/verify-otp", "/api/verify-otp/"], async (req, res) => {
  if (req.body.otp === "123456") return res.json({ success: true });
  res.status(400).json({ success: false });
});

// AI Food Analysis
const foodAnalysisHandler = async (req: express.Request, res: express.Response) => {
  console.log(`[API Call] analyze-food | Method: ${req.method} | URL: ${req.url} | Body: ${req.body ? "present" : "missing"}`);
  
  if (req.method !== "POST") {
    return res.status(405).json({ 
      error: "POST required", 
      message: `You sent a ${req.method} request. Food analysis requires POST with image data.`
    });
  }

  try {
    const { image } = req.body;
    if (!image) return res.status(400).json({ error: "No image data" });

    const key = process.env.GEMINI_API_KEY;
    if (!key || key === "AI Studio Free Tier") {
      console.warn("[AI] No valid Gemini API key found. Using mock response.");
      return res.json({
        isEdible: true,
        qualityScore: 90,
        analysis: "Safety audit passed (Simulator Mode)",
        foodType: "Analyzed Item"
      });
    }

    const genAI = new GoogleGenAI(key);
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });
    const prompt = "Perform a food safety audit. Is this food fresh? Respond in JSON exactly: { \"isEdible\": boolean, \"qualityScore\": number, \"analysis\": \"string summary\", \"foodType\": \"string\" }";
    
    const base64Data = image.includes(",") ? image.split(",")[1] : image;
    const result = await model.generateContent([
      prompt,
      { inlineData: { mimeType: "image/jpeg", data: base64Data } },
    ]);

    const text = (await result.response).text().trim();
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    const cleanJson = jsonMatch ? jsonMatch[0] : text;
    res.json(JSON.parse(cleanJson));
  } catch (err: any) {
    console.error("[AI Error]", err);
    res.status(500).json({ error: "AI Error", message: err.message });
  }
};

// Extremely explicit route registration
app.post("/api/analyze-food", foodAnalysisHandler);
app.post("/api/analyze-food/", foodAnalysisHandler);
app.get("/api/analyze-food", foodAnalysisHandler); 
app.get("/api/analyze-food/", foodAnalysisHandler);

app.use("/api/*", (req, res) => {
  console.warn(`[API 404] ${req.method} ${req.originalUrl}`);
  res.status(404).json({ 
    error: "API Route Not Found", 
    method: req.method,
    path: req.originalUrl,
    tip: "Check if the frontend is using the correct URL and method." 
  });
});

// 5. Build/Start logic
async function initServer() {
  if (process.env.NODE_ENV !== "production") {
    // Development mode
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    // Production mode
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath, { index: false }));

    app.get("*", (req, res) => {
      try {
        const indexPath = path.join(distPath, "index.html");
        if (!fs.existsSync(indexPath)) return res.status(404).send("Build not found");
        
        let html = fs.readFileSync(indexPath, "utf-8");
        const clientConfig = {
          VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL,
          VITE_SUPABASE_ANON_KEY: process.env.VITE_SUPABASE_ANON_KEY,
        };
        html = html.replace("<head>", `<head><script>window.ENV = ${JSON.stringify(clientConfig)};</script>`);
        res.send(html);
      } catch (err) {
        res.status(500).send("Server Error");
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[Server] Listening on port ${PORT}`);
  });
}

initServer();

