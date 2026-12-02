export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowedOrigin = env.ALLOWED_ORIGIN || "https://biosparkai.github.io";
    const corsHeaders = {
      "Access-Control-Allow-Origin": origin === allowedOrigin ? origin : allowedOrigin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin"
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const url = new URL(request.url);
    if (url.pathname !== "/api/generate" || request.method !== "POST") {
      return Response.json({ error: "Not found" }, { status: 404, headers: corsHeaders });
    }

    if (!env.OPENAI_API_KEY) {
      return Response.json({ error: "AI service is not configured" }, { status: 503, headers: corsHeaders });
    }

    try {
      const data = await request.json();
      const { name, profession, platform, tone, keywords = "", length = "short", language = "en" } = data || {};
      if (typeof name !== "string" || !name.trim() || typeof profession !== "string" || !profession.trim()) {
        return Response.json({ error: "Name and profession are required" }, { status: 400, headers: corsHeaders });
      }

      const languageName = ({ en: "English", fr: "French", ar: "Arabic" })[language] || "English";
      const prompt = [
        "You write excellent, original social-media bios.",
        "Return exactly one JSON object with a single key bios, whose value is an array of exactly 5 distinct strings.",
        "Do not include markdown or text outside the JSON object.",
        "Write every bio in " + languageName + ".",
        "User name or brand: " + name.trim().slice(0, 70),
        "Profession or passion: " + profession.trim().slice(0, 100),
        "Platform: " + String(platform || "Instagram").slice(0, 40),
        "Tone: " + String(tone || "minimal").slice(0, 30),
        "Length: " + String(length || "short").slice(0, 20),
        "Keywords: " + String(keywords).slice(0, 160),
        "Make the five options meaningfully different, natural, polished, and suitable for the selected platform."
      ].join("\n");

      const aiResponse = await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: {
          "Authorization": "Bearer " + env.OPENAI_API_KEY,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: env.OPENAI_MODEL || "gpt-4.1-mini",
          input: prompt,
          text: { format: { type: "json_object" } },
          max_output_tokens: 700
        })
      });

      const aiData = await aiResponse.json();
      if (!aiResponse.ok) {
        return Response.json({ error: "AI provider request failed", details: aiData.error?.message || "Unknown provider error" }, { status: 502, headers: corsHeaders });
      }

      let outputText = aiData.output_text;
      if (!outputText && Array.isArray(aiData.output)) {
        outputText = aiData.output.flatMap(item => item.content || []).find(part => part.type === "output_text")?.text;
      }
      if (!outputText) throw new Error("The AI response was empty");

      const parsed = JSON.parse(outputText);
      const bios = Array.isArray(parsed.bios) ? parsed.bios.filter(x => typeof x === "string").slice(0, 5) : [];
      if (bios.length !== 5) throw new Error("The AI response did not contain five bios");

      return Response.json({ bios }, { headers: { ...corsHeaders, "Cache-Control": "no-store" } });
    } catch (error) {
      return Response.json({ error: "Could not generate bios", details: error.message }, { status: 500, headers: corsHeaders });
    }
  }
};
