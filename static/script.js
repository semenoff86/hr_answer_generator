/**
 * Отправка формы на /generate и копирование результата в буфер обмена.
 */

(function () {
  const form = document.getElementById("gen-form");
  const resumeEl = document.getElementById("resume");
  const vacancyEl = document.getElementById("vacancy");
  const toneEl = document.getElementById("tone");
  const formError = document.getElementById("form-error");
  const btnGenerate = document.getElementById("btn-generate");
  const btnLabel = btnGenerate.querySelector(".btn-label");
  const btnSpinner = btnGenerate.querySelector(".btn-spinner");
  const resultEl = document.getElementById("result");
  const btnImprove = document.getElementById("btn-improve");
  const btnCopy = document.getElementById("btn-copy");
  const toast = document.getElementById("toast");

  let lastText = "";

  function showFormError(message) {
    formError.textContent = message;
    formError.classList.remove("hidden");
  }

  function clearFormError() {
    formError.textContent = "";
    formError.classList.add("hidden");
  }

  function setLoading(loading) {
    btnGenerate.disabled = loading;
    btnLabel.classList.toggle("hidden", loading);
    btnSpinner.classList.toggle("hidden", !loading);
  }

  function renderResult(text, isPlaceholder) {
    resultEl.innerHTML = "";
    if (isPlaceholder) {
      const p = document.createElement("p");
      p.className = "placeholder";
      p.textContent = text;
      resultEl.appendChild(p);
      btnImprove.disabled = true;
      btnCopy.disabled = true;
      lastText = "";
      return;
    }
    resultEl.textContent = text;
    btnImprove.disabled = !text;
    btnCopy.disabled = !text;
    lastText = text;
  }

  function showToast() {
    toast.classList.remove("hidden");
    // reflow для перезапуска анимации
    void toast.offsetWidth;
    toast.classList.add("show");
    window.clearTimeout(showToast._t);
    showToast._t = window.setTimeout(function () {
      toast.classList.remove("show");
      window.setTimeout(function () {
        toast.classList.add("hidden");
      }, 320);
    }, 1800);
  }

  form.addEventListener("submit", async function (e) {
    e.preventDefault();
    clearFormError();

    const resume = resumeEl.value.trim();
    const vacancy = vacancyEl.value.trim();
    const tone = toneEl.value;

    if (!resume) {
      showFormError("Заполните поле «Резюме».");
      resumeEl.focus();
      return;
    }
    if (!vacancy) {
      showFormError("Заполните поле «Описание вакансии».");
      vacancyEl.focus();
      return;
    }

    setLoading(true);
    renderResult("Генерация…", true);

    try {
      const res = await fetch("/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resume, vacancy, tone }),
      });

      const data = await res.json().catch(function () {
        return {};
      });

      if (!res.ok || data.ok === false) {
        const errMsg =
          (data && data.error) ||
          "Не удалось получить ответ. Проверьте ключ API и подключение.";
        showFormError(errMsg);
        renderResult("Ошибка при генерации. См. сообщение выше.", true);
        return;
      }

      if (data.ok && typeof data.text === "string") {
        renderResult(data.text, false);
      } else {
        showFormError("Неожиданный формат ответа сервера.");
        renderResult("Ошибка: некорректный ответ.", true);
      }
    } catch (err) {
      showFormError("Сетевая ошибка: " + (err && err.message ? err.message : String(err)));
      renderResult("Не удалось связаться с сервером.", true);
    } finally {
      setLoading(false);
    }
  });

  btnCopy.addEventListener("click", async function () {
    if (!lastText) return;
    try {
      await navigator.clipboard.writeText(lastText);
      showToast();
    } catch {
      /* fallback для ограниченных контекстов */
      try {
        const ta = document.createElement("textarea");
        ta.value = lastText;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.left = "-9999px";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        showToast();
      } catch (e2) {
        showFormError("Не удалось скопировать текст в буфер обмена.");
      }
    }
  });

  btnImprove.addEventListener("click", async function () {
    clearFormError();
    const resume = resumeEl.value.trim();
    const vacancy = vacancyEl.value.trim();
    const tone = toneEl.value;
    const draft = lastText.trim();

    if (!resume || !vacancy || !draft) {
      showFormError("Чтобы улучшить отклик, заполните форму и сначала сгенерируйте текст.");
      return;
    }

    btnImprove.disabled = true;
    btnCopy.disabled = true;
    renderResult("Улучшаем текст…", true);

    try {
      const res = await fetch("/improve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resume, vacancy, tone, draft }),
      });

      const data = await res.json().catch(function () {
        return {};
      });
      if (!res.ok || data.ok === false) {
        const errMsg = (data && data.error) || "Не удалось улучшить отклик.";
        showFormError(errMsg);
        renderResult("Ошибка при улучшении текста.", true);
        return;
      }

      if (data.ok && typeof data.text === "string") {
        renderResult(data.text, false);
        showToast();
      } else {
        showFormError("Неожиданный формат ответа сервера.");
        renderResult("Ошибка: некорректный ответ.", true);
      }
    } catch (err) {
      showFormError("Сетевая ошибка: " + (err && err.message ? err.message : String(err)));
      renderResult("Не удалось связаться с сервером.", true);
    } finally {
      btnImprove.disabled = !lastText;
      btnCopy.disabled = !lastText;
    }
  });
})();
