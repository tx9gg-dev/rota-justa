#!/usr/bin/env python3
"""Converte docs/*.md em site/termos/*.html (conversor mínimo, sem dependências)."""
import html
import re
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
SAIDAS = {
    "CLAUSULAS-MOTORISTAS.md": ("motorista.html", "Cláusulas do Motorista Parceiro"),
    "TERMOS-PASSAGEIRO.md": ("passageiro.html", "Termos de Uso do Passageiro"),
    "PRIVACIDADE.md": ("privacidade.html", "Política de Privacidade"),
}

CSS = """body{font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;max-width:720px;margin:0 auto;padding:24px 18px 60px;color:#10282A;background:#FFF6EE;line-height:1.6}
h1{color:#0B5F63;font-size:26px}h2{color:#0B5F63;font-size:18px;margin-top:28px}
blockquote{background:#FFF0EB;border-left:4px solid #FF6B57;margin:16px 0;padding:10px 14px;border-radius:8px;font-size:14px}
li{margin:4px 0}a{color:#0B5F63}code{background:#DFF1EC;padding:1px 5px;border-radius:4px}"""


def inline(t: str) -> str:
    t = html.escape(t, quote=False)
    t = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", t)
    t = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", r'<a href="\2">\1</a>', t)
    return t


def converter(md: str) -> str:
    out, lista = [], False
    for linha in md.splitlines():
        s = linha.rstrip()
        if lista and not s.startswith("- "):
            out.append("</ul>")
            lista = False
        if not s:
            continue
        if s.startswith("# "):
            out.append(f"<h1>{inline(s[2:])}</h1>")
        elif s.startswith("## "):
            out.append(f"<h2>{inline(s[3:])}</h2>")
        elif s.startswith("> "):
            out.append(f"<blockquote>{inline(s[2:])}</blockquote>")
        elif s.startswith("- "):
            if not lista:
                out.append("<ul>")
                lista = True
            out.append(f"<li>{inline(s[2:])}</li>")
        else:
            out.append(f"<p>{inline(s)}</p>")
    if lista:
        out.append("</ul>")
    return "\n".join(out)


def main() -> None:
    destino = RAIZ / "site" / "termos"
    destino.mkdir(parents=True, exist_ok=True)
    for origem, (arquivo, titulo) in SAIDAS.items():
        corpo = converter((RAIZ / "docs" / origem).read_text(encoding="utf-8"))
        pagina = (
            f'<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">'
            f'<meta name="viewport" content="width=device-width,initial-scale=1">'
            f"<title>{html.escape(titulo)} · Rota Justa</title><style>{CSS}</style></head>"
            f"<body>{corpo}</body></html>"
        )
        (destino / arquivo).write_text(pagina, encoding="utf-8")
        print("gerado", destino / arquivo)


if __name__ == "__main__":
    main()
