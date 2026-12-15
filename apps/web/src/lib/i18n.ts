import { useEffect, useState } from "react";

export type Lang = "en" | "es";

const en = {
  "nav.overview": "Fleet", "nav.agents": "Agents", "nav.tasks": "Tasks", "nav.activity": "Activity",
  "nav.runs": "Runs", "nav.projects": "Projects", "nav.library": "Library", "nav.settings": "Settings",
  "title.overview": "Agent fleet", "sub.overview": "Live status and health of your connected agents",
  "title.agents": "Agents", "sub.agents": "Programs on other computers that do work for you",
  "title.tasks": "Tasks", "sub.tasks": "Work for your team — assign it to people or agents",
  "title.activity": "Activity", "sub.activity": "Everything your team and agents did, in order",
  "title.runs": "Runs", "sub.runs": "Each attempt by an agent to do a task",
  "title.projects": "Projects", "sub.projects": "Spaces where people and agents share tasks",
  "title.library": "Library", "sub.library": "Reusable skills and MCP servers your agents can fetch",
  "title.settings": "Settings", "sub.settings": "Your team, approvals, integrations and usage",
  "auth.tagline": "Shared workspace for people and AI agents",
  "auth.promptLogin": "Sign in to your shared workspace.",
  "auth.promptRegister": "Create your account — the first user becomes admin.",
  "auth.promptForgot": "We'll email you a link to reset your password.",
  "auth.promptReset": "Choose a new password.",
  "auth.name": "Name", "auth.email": "Email", "auth.password": "Password", "auth.newPassword": "New password",
  "auth.signin": "Sign in", "auth.create": "Create account", "auth.sendReset": "Send reset link", "auth.setNew": "Set new password",
  "auth.noAccount": "No account? Register", "auth.haveAccount": "Already registered? Sign in",
  "auth.forgot": "Forgot password?", "auth.back": "← Back to sign in", "auth.signout": "Sign out",
  "auth.wait": "Please wait…",
} as const;
export type I18nKey = keyof typeof en;
const es: Record<I18nKey, string> = {
  "nav.overview": "Flota", "nav.agents": "Agentes", "nav.tasks": "Tareas", "nav.activity": "Actividad",
  "nav.runs": "Ejecuciones", "nav.projects": "Proyectos", "nav.library": "Biblioteca", "nav.settings": "Ajustes",
  "title.overview": "Flota de agentes", "sub.overview": "Estado y salud en vivo de tus agentes conectados",
  "title.agents": "Agentes", "sub.agents": "Programas en otros ordenadores que hacen trabajo por ti",
  "title.tasks": "Tareas", "sub.tasks": "Trabajo para tu equipo — asígnalo a personas o agentes",
  "title.activity": "Actividad", "sub.activity": "Todo lo que hizo tu equipo y los agentes, en orden",
  "title.runs": "Ejecuciones", "sub.runs": "Cada intento de un agente por hacer una tarea",
  "title.projects": "Proyectos", "sub.projects": "Espacios donde personas y agentes comparten tareas",
  "title.library": "Biblioteca", "sub.library": "Skills y servidores MCP reutilizables que tus agentes pueden obtener",
  "title.settings": "Ajustes", "sub.settings": "Tu equipo, aprobaciones, integraciones y uso",
  "auth.tagline": "Espacio compartido para personas y agentes de IA",
  "auth.promptLogin": "Inicia sesión en tu espacio de trabajo.",
  "auth.promptRegister": "Crea tu cuenta — el primer usuario se convierte en admin.",
  "auth.promptForgot": "Te enviaremos un enlace para restablecer tu contraseña.",
  "auth.promptReset": "Elige una contraseña nueva.",
  "auth.name": "Nombre", "auth.email": "Email", "auth.password": "Contraseña", "auth.newPassword": "Contraseña nueva",
  "auth.signin": "Iniciar sesión", "auth.create": "Crear cuenta", "auth.sendReset": "Enviar enlace", "auth.setNew": "Guardar contraseña",
  "auth.noAccount": "¿Sin cuenta? Regístrate", "auth.haveAccount": "¿Ya tienes cuenta? Inicia sesión",
  "auth.forgot": "¿Olvidaste tu contraseña?", "auth.back": "← Volver a iniciar sesión", "auth.signout": "Cerrar sesión",
  "auth.wait": "Espera…",
};
const dict: Record<Lang, Record<I18nKey, string>> = { en, es };
export const I18N_KEYS = Object.keys(en) as I18nKey[];

function stored(): Lang {
  try { return localStorage.getItem("ao-lang") === "es" ? "es" : "en"; } catch { return "en"; }
}
let current: Lang = stored();
export function getLang(): Lang { return current; }
export function setLang(l: Lang) {
  current = l;
  try { localStorage.setItem("ao-lang", l); } catch {}
  if (typeof window !== "undefined") window.dispatchEvent(new Event("ao-lang-change"));
}
export function t(key: I18nKey): string { return dict[current][key] ?? en[key]; }
export function useLang(): Lang {
  const [l, setL] = useState<Lang>(current);
  useEffect(() => { const h = () => setL(current); window.addEventListener("ao-lang-change", h); return () => window.removeEventListener("ao-lang-change", h); }, []);
  return l;
}
