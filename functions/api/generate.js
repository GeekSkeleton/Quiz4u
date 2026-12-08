
export async function onRequestPost(context) {
  try {
    const body = await context.request.json();

    const {
      subject,
      count,
      difficulty,
      grade,
      questionTypes
    } = body;

    if (!subject || !context.env.AI) {
      return Response.json(
        { error: "Missing subject or AI binding" },
        { status: 400 }
      );
    }

    const prompt = `Create a quiz about: ${subject}.
Generate exactly ${Math.min(Math.max(Number(count) || 10, 1), 30)} questions.
Difficulty: ${difficulty || "medium"}.
Grade level: ${grade || "general"}.
Allowed question types: ${(questionTypes || ["multiple_choice", "true_false"]).join(", ")}.

Return ONLY valid JSON in this format:
{
  "questions": [
    {
      "type": "multiple_choice",
      "question": "Question text",
      "options": ["A", "B", "C", "D"],
      "correctAnswer": "A",
      "explanation": "Explanation"
    }
  ]
}`;

    const result = await context.env.AI.run(
      "@cf/meta/llama-3.1-8b-instruct",
      {
        messages: [
          {
            role: "system",
            content: "You are a careful quiz generator. Return valid JSON only."
          },
          {
            role: "user",
            content: prompt
          }
        ]
      }
    );

    const responseText = result.response;

    return Response.json({
      success: true,
      result: responseText
    });

  } catch (error) {
    return Response.json(
      { error: "Quiz generation failed" },
      { status: 500 }
    );
  }
}
