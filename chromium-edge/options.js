"use strict";

/* global SOAA */

const els = {
  silo: document.getElementById("silo"),
  endpoint: document.getElementById("endpoint"),
  apiKey: document.getElementById("api-key"),
  clientId: document.getElementById("client-id"),
  soaaToken: document.getElementById("soaa-token"),
  soaaTestConnection: document.getElementById("soaa-test-connection"),
  soaaConnectionStatus: document.getElementById("soaa-connection-status"),
  redirectUri: document.getElementById("redirect-uri"),
  copyRedirect: document.getElementById("copy-redirect"),
  oauthConnect: document.getElementById("oauth-connect"),
  oauthDisconnect: document.getElementById("oauth-disconnect"),
  oauthStatus: document.getElementById("oauth-status"),
  scanHistory: document.getElementById("scan-history"),
  historyStatus: document.getElementById("history-status"),
  countPlaylists: document.getElementById("count-playlists"),
  countWatch: document.getElementById("count-watch"),
  countHistory: document.getElementById("count-history"),
  clearData: document.getElementById("clear-data"),
  status: document.getElementById("status")
};

function setStatus(message, tone) {
  SOAA.toast(els.status, message, tone);
}

async function loadSettings() {
  const settings = await SOAA.getSettings();
  els.silo.value = settings.silo || "";
  els.endpoint.value = settings.endpoint || "";
  els.apiKey.value = settings.apiKey || "";
  els.clientId.value = settings.clientId || "";
  els.soaaToken.value = settings.soaaToken || "";
}

async function persist() {
  await SOAA.saveSettings({
    silo: els.silo.value.trim(),
    endpoint: els.endpoint.value.trim(),
    apiKey: els.apiKey.value.trim(),
    clientId: els.clientId.value.trim(),
    soaaToken: els.soaaToken.value.trim()
  });
  setStatus("Configuração salva.", "ok");
}

async function testSoaaConnection() {
  els.soaaTestConnection.disabled = true;
  els.soaaConnectionStatus.textContent = "Testando o pareamento local com o SOAA…";
  els.soaaConnectionStatus.dataset.tone = "info";
  try {
    await persist();
    const response = await browser.runtime.sendMessage({
      type: "soaa:study:request",
      url: "http://127.0.0.1:3333/api/extension/status"
    });
    if (!response?.ok) {
      if (response?.status === 404) throw new Error("Atualize o SOAA Desktop para concluir o pareamento.");
      const detail = response?.data?.error || response?.error;
      throw new Error(detail || (response?.status === 401
        ? "Código de pareamento recusado. Copie o código atual no SOAA Desktop."
        : "SOAA Desktop indisponível. Abra o aplicativo e confira o código de pareamento."));
    }
    els.soaaConnectionStatus.textContent = "SOAA conectado. O pareamento local foi validado.";
    els.soaaConnectionStatus.dataset.tone = "ok";
  } catch (error) {
    els.soaaConnectionStatus.textContent = String(error?.message || error);
    els.soaaConnectionStatus.dataset.tone = "error";
  } finally {
    els.soaaTestConnection.disabled = false;
  }
}

async function refreshOauth() {
  const response = await browser.runtime.sendMessage({ type: "soaa:oauth-status" });
  if (!response || !response.ok) {
    els.oauthStatus.textContent = (response && response.error) || "Falha ao consultar o OAuth.";
    return;
  }
  const status = response.status;
  els.redirectUri.value = status.redirectUri || "";

  if (!status.connected) {
    els.oauthStatus.textContent = "Não conectado.";
    els.oauthStatus.dataset.tone = "info";
    return;
  }
  if (status.expired) {
    els.oauthStatus.textContent = "Token expirado — conecte novamente.";
    els.oauthStatus.dataset.tone = "error";
    return;
  }
  const when = new Date(status.expiresAt || Date.now()).toLocaleString("pt-BR");
  els.oauthStatus.textContent = `Conectado até ${when}.`;
  els.oauthStatus.dataset.tone = "ok";
}

async function refreshCounts() {
  const [playlists, watch, history] = await Promise.all([
    SOAA.getPlaylists(),
    SOAA.getWatch(),
    SOAA.getHistory()
  ]);
  els.countPlaylists.textContent = String(playlists.length);
  els.countWatch.textContent = String(Object.keys(watch).length);
  els.countHistory.textContent = String(history.count || 0);
  els.historyStatus.textContent = history.updatedAt
    ? `Último histórico: ${new Date(history.updatedAt).toLocaleString("pt-BR")} · ${history.count} vídeos.`
    : "Nenhuma leitura ainda.";
}

async function connect() {
  await persist();
  els.oauthConnect.disabled = true;
  els.oauthStatus.textContent = "Abrindo autorização do Google…";
  try {
    const response = await browser.runtime.sendMessage({ type: "soaa:oauth-connect" });
    if (!response || !response.ok) throw new Error((response && response.error) || "Falha no OAuth.");
    setStatus("Conta Google conectada.", "ok");
    await refreshOauth();
  } catch (error) {
    setStatus(String((error && error.message) || error), "error");
  } finally {
    els.oauthConnect.disabled = false;
  }
}

async function disconnect() {
  await browser.runtime.sendMessage({ type: "soaa:oauth-disconnect" });
  setStatus("Conta desconectada.", "ok");
  await refreshOauth();
}

async function importHistory() {
  els.scanHistory.disabled = true;
  els.historyStatus.textContent = "Lendo o histórico (pode levar ~20s)…";
  try {
    const response = await browser.runtime.sendMessage({ type: "soaa:scan-history" });
    if (!response || !response.ok) throw new Error((response && response.error) || "Falha ao ler o histórico.");
    setStatus(`Histórico atualizado: ${response.history.count} vídeos.`, "ok");
    await refreshCounts();
  } catch (error) {
    setStatus(String((error && error.message) || error), "error");
    els.historyStatus.textContent = "Falha ao ler o histórico.";
  } finally {
    els.scanHistory.disabled = false;
  }
}

async function clearData() {
  if (!window.confirm("Apagar playlists, cronômetro e histórico salvos nesta extensão?")) return;
  await SOAA.clearAll();
  setStatus("Dados da extensão apagados.", "ok");
  await refreshCounts();
}

async function copyRedirect() {
  try {
    await navigator.clipboard.writeText(els.redirectUri.value);
    setStatus("Redirect URI copiada.", "ok");
  } catch {
    els.redirectUri.select();
    setStatus("Selecione e copie manualmente (Ctrl+C).", "error");
  }
}

async function init() {
  await loadSettings();
  await Promise.all([refreshOauth(), refreshCounts()]);

  for (const field of [els.silo, els.endpoint, els.apiKey, els.clientId, els.soaaToken]) {
    field.addEventListener("change", () => void persist());
  }

  els.copyRedirect.addEventListener("click", () => void copyRedirect());
  els.soaaTestConnection.addEventListener("click", () => void testSoaaConnection());
  els.oauthConnect.addEventListener("click", () => void connect());
  els.oauthDisconnect.addEventListener("click", () => void disconnect());
  els.scanHistory.addEventListener("click", () => void importHistory());
  els.clearData.addEventListener("click", () => void clearData());
}

void init();
