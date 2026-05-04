# -*- coding: utf-8 -*-
"""
Генератор отклика на вакансию: Flask + Proxy API (OpenAI-совместимый чат).
"""

import os
import re

import requests
from dotenv import load_dotenv
from flask import Flask, jsonify, render_template, request

load_dotenv()

app = Flask(__name__)

# OpenAI-совместимый endpoint Proxy API
PROXY_API_URL = "https://proxyapi.ru/v1/chat/completions"
# Модель по умолчанию (можно заменить на gpt-3.5-turbo при необходимости)
DEFAULT_MODEL = "gpt-4o-mini"
REQUEST_TIMEOUT = 30


def _build_user_prompt(resume: str, vacancy: str, tone: str) -> str:
    """Формирует текст пользовательского сообщения для чата."""
    return (
        "Ты помогаешь написать отклик на вакансию.\n"
        f"Резюме кандидата: {resume}\n"
        f"Описание вакансии: {vacancy}\n"
        f"Тон отклика: {tone}\n"
        "Напиши короткий, убедительный отклик (3-5 предложений)."
    )


def _extract_api_error(response: requests.Response) -> str:
    """Пытается достать понятное сообщение об ошибке из ответа API."""
    try:
        data = response.json()
        err = data.get("error")
        if isinstance(err, dict):
            msg = err.get("message") or err.get("type") or str(err)
        elif isinstance(err, str):
            msg = err
        else:
            msg = None
        if msg:
            return str(msg)
    except (ValueError, requests.exceptions.JSONDecodeError):
        pass
    text = (response.text or "").strip()
    if text and len(text) < 500:
        return text
    return f"HTTP {response.status_code}"


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/generate", methods=["POST"])
def generate():
    """
    Принимает JSON: resume, vacancy, tone.
    Возвращает JSON: { "ok": true, "text": "..." } или { "ok": false, "error": "..." }.
    """
    if not request.is_json:
        return jsonify(ok=False, error="Ожидается JSON (Content-Type: application/json)."), 400

    data = request.get_json(silent=True) or {}
    resume = (data.get("resume") or "").strip()
    vacancy = (data.get("vacancy") or "").strip()
    tone = (data.get("tone") or "деловой").strip()

    if not resume:
        return jsonify(ok=False, error="Заполните поле «Резюме»."), 400
    if not vacancy:
        return jsonify(ok=False, error="Заполните поле «Описание вакансии»."), 400

    api_key = os.environ.get("PROXY_API_KEY", "").strip()
    if not api_key:
        return (
            jsonify(
                ok=False,
                error="Не задан PROXY_API_KEY. Создайте файл .env по образцу .env.example.",
            ),
            500,
        )

    user_content = _build_user_prompt(resume, vacancy, tone)

    payload = {
        "model": DEFAULT_MODEL,
        "messages": [
            {
                "role": "system",
                "content": (
                    "Ты опытный карьерный консультант. Пишешь отклики на русском языке, "
                    "без воды, по делу, в заданном тоне."
                ),
            },
            {"role": "user", "content": user_content},
        ],
        "temperature": 0.7,
    }

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }

    try:
        resp = requests.post(
            PROXY_API_URL,
            json=payload,
            headers=headers,
            timeout=REQUEST_TIMEOUT,
        )
    except requests.exceptions.Timeout:
        return (
            jsonify(
                ok=False,
                error="Превышено время ожидания ответа (30 с). Попробуйте ещё раз.",
            ),
            504,
        )
    except requests.exceptions.RequestException as e:
        return jsonify(ok=False, error=f"Ошибка сети: {e}"), 502

    if resp.status_code != 200:
        return jsonify(ok=False, error=_extract_api_error(resp)), resp.status_code

    try:
        body = resp.json()
    except ValueError:
        return jsonify(ok=False, error="Некорректный JSON в ответе API."), 502

    choices = body.get("choices") or []
    if not choices:
        return jsonify(ok=False, error="Пустой ответ модели (нет choices)."), 502

    message = (choices[0] or {}).get("message") or {}
    content = message.get("content")
    if content is None:
        return jsonify(ok=False, error="В ответе нет текста сообщения."), 502

    # Иногда content приходит списком (мультимодальные ответы) — склеиваем текстовые части
    if isinstance(content, list):
        parts = []
        for part in content:
            if isinstance(part, dict) and part.get("type") == "text":
                parts.append(part.get("text", ""))
            elif isinstance(part, str):
                parts.append(part)
        text = "\n".join(p for p in parts if p).strip()
    else:
        text = str(content).strip()

    if not text:
        return jsonify(ok=False, error="Модель вернула пустой текст."), 502

    # Убираем случайные markdown-обёртки ```...``` если модель их добавила
    text = re.sub(r"^```(?:\w*)?\s*", "", text)
    text = re.sub(r"\s*```$", "", text).strip()

    return jsonify(ok=True, text=text)


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=True)
