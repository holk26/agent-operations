import { useEffect, useState } from "react";

export type Lang = "en" | "es";

const en = {
  "nav.overview": "Overview", "nav.agents": "Agents", "nav.tasks": "Tasks", "nav.activity": "Activity",
  "nav.runs": "Runs", "nav.projects": "Projects", "nav.library": "Library", "nav.settings": "Settings",
  "title.overview": "Overview", "sub.overview": "What's happening across your agents and tasks",
  "title.agents": "Agents", "sub.agents": "Programs on other computers that do work for you",
  "title.tasks": "Tasks", "sub.tasks": "Work you want done — by people or by agents",
  "title.activity": "Activity", "sub.activity": "Everything that happened, in order",
  "title.runs": "Runs", "sub.runs": "Each attempt by an agent to do a task",
  "title.projects": "Projects", "sub.projects": "Groups of people and agents working together",
  "title.library": "Library", "sub.library": "Reusable skills and MCP servers your agents can fetch",
  "title.settings": "Settings", "sub.settings": "Your team, approvals, integrations and usage",
  "auth.tagline": "Control plane for distributed AI agents",
  "auth.promptLogin": "Sign in to your control plane.",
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
  "nav.overview": "Resumen", "nav.agents": "Agentes", "nav.tasks": "Tareas", "nav.activity": "Actividad",
  "nav.runs": "Ejecuciones", "nav.projects": "Proyectos", "nav.library": "Biblioteca", "nav.settings": "Ajustes",
  "title.overview": "Resumen", "sub.overview": "Qué está pasando con tus agentes y tareas",
  "title.agents": "Agentes", "sub.agents": "Programas en otros ordenadores que hacen trabajo por ti",
  "title.tasks": "Tareas", "sub.tasks": "Trabajo que quieres hecho — por personas o por agentes",
  "title.activity": "Actividad", "sub.activity": "Todo lo que ha pasado, en orden",
  "title.runs": "Ejecuciones", "sub.runs": "Cada intento de un agente por hacer una tarea",
  "title.projects": "Proyectos", "sub.projects": "Grupos de personas y agentes trabajando juntos",
  "title.library": "Biblioteca", "sub.library": "Skills y servidores MCP reutilizables que tus agentes pueden obtener",
  "title.settings": "Ajustes", "sub.settings": "Tu equipo, aprobaciones, integraciones y uso",
  "auth.tagline": "Plataforma de control para agentes de IA distribuidos",
  "auth.promptLogin": "Inicia sesión en tu plataforma de control.",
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
