
import { auth } from "../../js/firebase.js";

import {
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

// Usuários autorizados a acessar o painel
const AUTHORIZED_UIDS = [
  "JyjJrQs0MXh8CPWhG7JGl5SZK8O2", // Proprietário
  "hhDhhMSxcvcVRtovVWAgF1XdEcx1"  // Usuário autorizado
];

// Verificar autorização
function isAuthorized(user) {
  return user && AUTHORIZED_UIDS.includes(user.uid);
}

// Elementos
const loginForm = document.getElementById("login-form");
const emailInput = document.getElementById("login-email");
const passwordInput = document.getElementById("login-password");
const loginButton = document.getElementById("login-submit");
const feedback = document.getElementById("login-feedback");
const togglePassword = document.getElementById("toggle-password");
const yearElement = document.getElementById("login-year");

// Ano atual
if (yearElement) {
  yearElement.textContent = new Date().getFullYear();
}

// Exibir mensagens
function showFeedback(message, type = "error") {
  if (!feedback) return;

  feedback.textContent = message;
  feedback.className = `login-feedback ${type}`;
  feedback.style.display = "block";
}

// Limpar mensagens
function clearFeedback() {
  if (!feedback) return;

  feedback.textContent = "";
  feedback.style.display = "none";
}

// Estado do botão
function setLoading(loading) {
  if (!loginButton) return;

  loginButton.disabled = loading;
  loginButton.textContent = loading
    ? "Entrando..."
    : "Entrar no painel";
}

// Traduzir erros
function getErrorMessage(error) {
  const messages = {
    "auth/invalid-credential":
      "E-mail ou senha incorretos.",

    "auth/user-not-found":
      "Nenhuma conta encontrada com esse e-mail.",

    "auth/wrong-password":
      "Senha incorreta.",

    "auth/invalid-email":
      "Digite um endereço de e-mail válido.",

    "auth/too-many-requests":
      "Muitas tentativas. Aguarde um pouco e tente novamente.",

    "auth/network-request-failed":
      "Erro de conexão. Verifique sua internet."
  };

  return messages[error.code] ||
    "Não foi possível entrar. Tente novamente.";
}

// Verificar sessão existente
onAuthStateChanged(auth, async (user) => {
  if (!user) return;

  if (isAuthorized(user)) {
    window.location.href = "index.html";
    return;
  }

  await signOut(auth);
  showFeedback("Acesso não autorizado.");
});

// Mostrar ou ocultar senha
if (togglePassword && passwordInput) {
  togglePassword.addEventListener("click", () => {
    const isPassword = passwordInput.type === "password";

    passwordInput.type = isPassword ? "text" : "password";

    togglePassword.textContent = isPassword
      ? "Ocultar"
      : "Mostrar";
  });
}

// Login
if (loginForm) {
  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    clearFeedback();

    const email = emailInput.value.trim();
    const password = passwordInput.value;

    if (!email || !password) {
      showFeedback("Preencha o e-mail e a senha.");
      return;
    }

    setLoading(true);

    try {
      const result = await signInWithEmailAndPassword(
        auth,
        email,
        password
      );

      if (!isAuthorized(result.user)) {
        await signOut(auth);

        showFeedback(
          "Esta conta não possui autorização para acessar o painel."
        );

        return;
      }

      showFeedback("Login realizado com sucesso!", "success");

      window.location.href = "index.html";

    } catch (error) {
      console.error("Erro no login:", error);
      showFeedback(getErrorMessage(error));

    } finally {
      setLoading(false);
    }
  });
}
