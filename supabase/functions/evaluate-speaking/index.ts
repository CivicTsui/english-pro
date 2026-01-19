// 引入 Deno 的服务库 (Supabase Edge Function 的标准写法)
import { serve } from "https://deno.land/std@0.168.0/http/server.ts"

// 配置跨域头 (允许浏览器直接调用)
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  // 1. 处理浏览器的“预检”请求 (OPTIONS)
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // 2. 获取前端传来的 JSON 数据
    const { question, answer } = await req.json()

    // 3. 从环境变量获取 API Key (防止 Key 泄露)
    // 注意：部署前需要用命令行设置这个变量
    const DEEPSEEK_API_KEY = Deno.env.get('DEEPSEEK_API_KEY')
    if (!DEEPSEEK_API_KEY) {
      throw new Error('后端未配置 DEEPSEEK_API_KEY')
    }

    // 4. 定义提示词 (Prompt) - 让 AI 扮演考官
    const systemPrompt = `
      你是一位专业的雅思口语考官。
      用户会提供一个"问题"和一个"学生的回答"(文本形式)。
      请根据回答的质量进行评分。
      
      注意：由于你是通过文本判断，"pronunciation" (发音) 请根据回答的拼写正确性、语流感和词汇的自然程度给出一个"预估分"。

      请严格按照以下 JSON 格式返回结果，不要包含任何 Markdown 格式(如 \`\`\`json)：
      {
        "pronunciation": "8.5", 
        "vocab": "7.0",
        "grammar": "6.5",
        "fluency": "7.5",
        "completeness": "8.0",
        "comment": "简短的中文评语，指出一个优点和一个改进建议(50字以内)。"
      }
    `

    const userContent = `问题: "${question}"\n学生回答: "${answer}"`

    // 5. 调用 DeepSeek API
    const response = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${DEEPSEEK_API_KEY}`
      },
      body: JSON.stringify({
        model: 'deepseek-chat', // 使用 DeepSeek V3
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userContent }
        ],
        temperature: 0.7,
        stream: false
      })
    })

    const aiData = await response.json()
    
    // 6. 检查 AI 是否返回了有效结果
    if (!aiData.choices || aiData.choices.length === 0) {
       console.error("DeepSeek 返回错误:", aiData)
       throw new Error('AI 服务暂时无法响应')
    }

    // 7. 清洗数据 (去掉可能存在的 markdown 符号)
    let content = aiData.choices[0].message.content
    // 有时候 AI 会返回 ```json { ... } ```，需要把符号去掉只留 JSON
    content = content.replace(/```json/g, '').replace(/```/g, '').trim()
    
    // 尝试解析 JSON
    const result = JSON.parse(content)

    // 8. 返回给前端
    return new Response(JSON.stringify(result), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })

  } catch (error) {
    console.error("函数执行出错:", error.message)
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 400,
    })
  }
})