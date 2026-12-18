import { useState, type ReactNode } from 'react';

// Prompt de roteador/switch (R1#, SW1(config-if)#, Router>) ou de shell ($).
const PROMPT_CLI = /^([A-Za-z][\w.-]*(?:\([^)]*\))?[#>])(\s*)(.*)$/;
const PROMPT_SH = /^(\$)(\s+)(.*)$/;

// Linguagens exibidas como terminal (fundo azul, cores por tipo de termo).
const TERMINAL = new Set(['cisco', 'bash', 'sh', 'shell', 'console', 'powershell', 'ps1', 'text', '']);

function isComment(line: string, lang: string) {
  const t = line.trimStart();
  if (lang === 'cisco') return t.startsWith('!');
  if (lang === 'bash' || lang === 'yaml' || lang === 'conf' || lang === 'nginx') return t.startsWith('#') && !PROMPT_CLI.test(t);
  return false;
}

// ---------- realce de sintaxe dos comandos ----------
const RX_IP = /^\d{1,3}(?:\.\d{1,3}){3}(?:\/\d{1,2})?$/;
const RX_IPV6 = /^[0-9a-f]{0,4}(?::[0-9a-f]{0,4}){2,7}(?:\/\d{1,3})?$/i;
const RX_MAC = /^[0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4}$|^(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/i;
const RX_IFACE =
  /^(?:(?:gigabit|fast|ten)?ethernet|gi?|fa|te|se(?:rial)?|lo(?:opback)?|vlan|tunnel|port-channel|po|eth|ens|enp|wlan|wlp|br|veth|tun)[\d/.:-]*\d[\d/.:-]*$|^(?:eth|ens|enp|wlan|wlp|br|tun|lo)\w*$/i;
const RX_NUM = /^\d+$/;
const RX_FLAG = /^--?[A-Za-z][\w-]*(?:=.*)?$/;
const RX_OP = /^(?:\||\|\||&&|>|>>|<|2>|2>&1|;)$/;
const NEGA = new Set(['no', 'shutdown', 'deny']);
const PRIV = new Set(['sudo', 'su', 'doas']);

type Tok = { t: string; c?: string };

function classify(tok: string, first: boolean, lang: string): string | undefined {
  if (/^\s+$/.test(tok)) return undefined;
  if (/^["'].*["']$/.test(tok)) return 'var(--t-str)';
  if (RX_OP.test(tok)) return 'var(--t-op)';
  if (lang !== 'cisco' && PRIV.has(tok)) return 'var(--t-priv)';
  if (first) return NEGA.has(tok) ? 'var(--t-neg)' : 'var(--t-cmd)';
  if (NEGA.has(tok) && lang === 'cisco') return 'var(--t-neg)';
  if (RX_IP.test(tok) || RX_IPV6.test(tok) || RX_MAC.test(tok)) return 'var(--t-ip)';
  if (RX_IFACE.test(tok)) return 'var(--t-iface)';
  if (RX_FLAG.test(tok)) return 'var(--t-flag)';
  if (RX_NUM.test(tok)) return 'var(--t-num)';
  return undefined;
}

/** Colore um comando: primeiro termo, interfaces, endereços, números, opções e operadores. */
function highlightCommand(cmd: string, lang: string): ReactNode {
  const ini = cmd.trimStart();
  if ((lang === 'cisco' || lang === 'text' || lang === '') && ini.startsWith('!') || (lang === 'bash' && ini.startsWith('#')))
    return <span className="italic text-[var(--code-comment)]">{cmd}</span>;
  const parts = cmd.match(/"[^"]*"|'[^']*'|\s+|[^\s]+/g) ?? [];
  const out: Tok[] = [];
  let first = true;
  let afterPriv = false;
  for (const p of parts) {
    out.push({ t: p, c: classify(p, first, lang) });
    if (/^\s+$/.test(p)) continue;
    if (lang !== 'cisco' && first && PRIV.has(p)) {
      afterPriv = true;
      first = false;
      continue;
    }
    if (afterPriv) {
      out[out.length - 1].c = 'var(--t-cmd)';
      afterPriv = false;
    }
    // depois de um operador (| ou &&) começa um novo comando
    first = RX_OP.test(p);
  }
  return out.map((x, i) =>
    x.c ? (
      <span key={i} style={{ color: x.c }} className={x.c === 'var(--t-cmd)' ? 'font-semibold' : undefined}>
        {x.t}
      </span>
    ) : (
      x.t
    ),
  );
}

function renderLine(line: string, lang: string, term: boolean): ReactNode {
  if (isComment(line, lang)) return <span className="italic text-[var(--code-comment)]">{line}</span>;
  const m = (lang === 'cisco' || lang === 'text' || lang === '' ? PROMPT_CLI : lang === 'bash' ? PROMPT_SH : null)?.exec(line);
  if (m) {
    return (
      <>
        <span className="font-semibold text-[var(--code-prompt)]">{m[1]}</span>
        {m[2]}
        {term ? highlightCommand(m[3], lang) : m[3]}
      </>
    );
  }
  // Em blocos de comandos sem prompt, a linha inteira é um comando; em saídas, fica como está.
  if (term && (lang === 'cisco' || lang === 'bash') && line.trim()) {
    const ind = line.match(/^\s*/)?.[0] ?? '';
    return (
      <>
        {ind}
        {highlightCommand(line.slice(ind.length), lang)}
      </>
    );
  }
  return term ? <span className="text-[var(--t-out)]">{line}</span> : line;
}

/** Texto copiável: remove o prompt de cada linha, para colar direto no terminal ou no roteador. */
function commandsOnly(code: string, lang: string) {
  if (lang !== 'cisco' && lang !== 'bash') return code;
  const re = lang === 'bash' ? PROMPT_SH : PROMPT_CLI;
  return code
    .split('\n')
    .map((l) => re.exec(l)?.[3] ?? l)
    .join('\n');
}

export function CodeBlock({ code, lang }: { code: string; lang: string }) {
  const [copied, setCopied] = useState(false);
  const rotulo = lang === 'cisco' ? 'Cisco IOS' : lang === 'bash' ? 'Linux' : lang === 'text' || !lang ? 'Saída' : lang;
  const term = TERMINAL.has(lang);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(commandsOnly(code, lang));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* área de transferência indisponível */
    }
  };

  const linhas = code.split('\n').map((line, i, arr) => (
    <span key={i}>
      {renderLine(line, lang, term)}
      {i < arr.length - 1 ? '\n' : ''}
    </span>
  ));

  if (term) {
    return (
      <div className="terminal my-4 overflow-hidden rounded-xl shadow-md">
        <div className="flex items-center justify-between gap-2 bg-[var(--t-bar)] px-3 py-1.5">
          <span className="font-mono text-sm font-semibold text-[var(--t-label)]">{rotulo}</span>
          <button
            type="button"
            onClick={copy}
            className="no-print min-h-8 rounded-md border border-white/20 bg-white/10 px-3 text-sm font-semibold text-white hover:bg-white/20"
            aria-label={copied ? 'Código copiado' : `Copiar o bloco de ${rotulo}`}
          >
            {copied ? 'Copiado' : 'Copiar'}
          </button>
        </div>
        <pre className="overflow-x-auto bg-[var(--t-bg)] p-4 font-mono text-[0.95rem] leading-relaxed text-[var(--t-fg)]">
          <code>{linhas}</code>
        </pre>
      </div>
    );
  }

  return (
    <div className="my-4 overflow-hidden rounded-xl border border-line bg-[var(--code-bg)]">
      <div className="flex items-center justify-between gap-2 border-b border-line bg-surface2 px-3 py-1">
        <span className="font-mono text-sm font-semibold text-muted">{rotulo}</span>
        <button
          type="button"
          onClick={copy}
          className="no-print min-h-8 rounded-md border border-line bg-surface px-3 text-sm font-semibold hover:bg-bg"
          aria-label={copied ? 'Código copiado' : `Copiar o bloco de ${rotulo}`}
        >
          {copied ? 'Copiado' : 'Copiar'}
        </button>
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-[0.95rem] leading-relaxed">
        <code>{linhas}</code>
      </pre>
    </div>
  );
}
