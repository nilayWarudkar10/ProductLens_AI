import os
from dotenv import load_dotenv
from google import genai

load_dotenv()

api_key = os.getenv("GEMINI_API_KEY")
model = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")

if not api_key or api_key == "your_gemini_api_key":
    raise ValueError("Gemini API key is missing")

client = genai.Client(api_key=api_key)

try:
    print("Testing model:", model)

    response = client.models.generate_content(
        model=model,
        contents="Describe Maggi noodles in three simple sentences."
    )

    print("Gemini is working!")
    print(response.text)

except Exception as e:
    print("Error type:", type(e).__name__)
    print("Actual error:", str(e))