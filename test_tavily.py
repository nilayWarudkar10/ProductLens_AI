import os
from dotenv import load_dotenv
from tavily import TavilyClient

load_dotenv()

key = os.getenv("TAVILY_API_KEY")

if not key or key == "your_tavily_api_key":
    raise ValueError("Tavily API key is missing or not configured")

client = TavilyClient(api_key=key)

try:
    response = client.search(
        query="Maggi 2 Minute Noodles ingredients India",
        search_depth="basic",
        max_results=5
    )

    print("Search successful!")
    print("Results:", len(response.get("results", [])))

    for result in response.get("results", []):
        print("\nTitle:", result.get("title"))
        print("URL:", result.get("url"))
        print("Content:", result.get("content"))

except Exception as e:
    print("Tavily error:", type(e).__name__)
    print(str(e))