"use client";

import Link from "./SiteLink";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Brand, Action, Label } from "./ui/Shared";
import { TimerDock } from "./account/StudyTimer";
import ThemeToggle from "./ui/ThemeToggle";
import Icon from "./ui/Icon";

function MenuGlyph() {
  return (
    <span className="menu-glyph" aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}

function DesktopGroup({ entry, current }) {
  const timer = useRef(null);
  const hovered = useRef(false);

  useEffect(() => () => clearTimeout(timer.current), []);

  function enter(event) {
    if (event.pointerType !== "mouse") return;
    clearTimeout(timer.current);
    const group = event.currentTarget;
    if (!group.open) {
      hovered.current = true;
      group.open = true;
    }
  }

  function leave(event) {
    if (event.pointerType !== "mouse") return;
    const group = event.currentTarget;
    timer.current = setTimeout(() => {
      if (!group.querySelector(":focus-visible")) group.open = false;
    }, 160);
  }

  return (
    <details
      name="desktop-links"
      className="nav-group"
      onPointerEnter={enter}
      onPointerLeave={leave}
      onToggle={(event) => {
        if (!event.currentTarget.open) hovered.current = false;
      }}
    >
      <summary
        onClick={(event) => {
          // A mouse click often follows pointer entry. Keep the freshly opened list visible.
          if (hovered.current && event.detail > 0) event.preventDefault();
          hovered.current = false;
        }}
      >
        {entry.label}
        <Icon name="down" size={18} />
      </summary>
      <div className="nav-children">
        {entry.children.map(({ link, label }, index) => (
          <Link key={link + index} href={link} aria-current={current(link)}>
            {label}
            <Icon name="chevron" size={18} />
          </Link>
        ))}
      </div>
    </details>
  );
}

function MobileLink({ item, current }) {
  return (
    <li>
      <Link href={item.link} aria-current={current(item.link)}>
        {item.label}
        <Icon name="arrow" size={18} />
      </Link>
    </li>
  );
}

export default function Header({ signedIn, nav, mobileLinks }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [submenu, setSubmenu] = useState(null);
  const header = useRef(null);
  const menu = useRef(null);
  const closeButton = useRef(null);
  const parentButton = useRef(null);
  const backButton = useRef(null);
  const current = (url) => (path === url || path.startsWith(url + "/") ? "page" : undefined);

  useEffect(() => {
    const dialog = menu.current;
    if (!dialog.open) return;
    if (submenu !== null) {
      dialog.querySelector("nav").scrollTop = 0;
      backButton.current?.focus({ preventScroll: true });
    } else {
      parentButton.current?.focus({ preventScroll: true });
      parentButton.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }, [submenu]);

  useEffect(() => {
    const bar = header.current;
    function dismiss(event) {
      if (event.type === "keydown" && event.key !== "Escape") return;
      const group = bar.querySelector(".nav-group[open]");
      if (!group) return;
      if (event.type === "keydown") {
        event.preventDefault();
        group.querySelector("summary").focus();
      } else if (
        group.contains(event.target) &&
        (event.type !== "click" || !event.target.closest("a"))
      ) {
        return;
      }
      group.open = false;
    }
    document.addEventListener("click", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", dismiss);
    return () => {
      document.removeEventListener("click", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", dismiss);
    };
  }, []);

  function showMenu(event) {
    // Give the dialog a return target on touch browsers that don't focus tapped buttons.
    event.currentTarget.focus({ preventScroll: true });
    parentButton.current = null;
    menu.current.showModal();
    menu.current.querySelector("nav").scrollTop = 0;
    closeButton.current.focus({ preventScroll: true });
    setOpen(true);
  }

  useEffect(() => {
    const bar = header.current;
    const dialog = menu.current;
    // Clamp elastic scrolling on touch devices at both ends of the page.
    const position = () =>
      Math.max(
        0,
        Math.min(window.scrollY, document.documentElement.scrollHeight - window.innerHeight),
      );
    let anchor;
    let frame = 0;

    function reveal() {
      anchor = position();
      bar.removeAttribute("data-retracted");
    }
    function update() {
      frame = 0;
      const y = position();
      if (
        y <= bar.offsetHeight ||
        dialog.open ||
        bar.querySelector(".nav-group[open], .study-trigger[aria-expanded=true], :focus-visible")
      ) {
        reveal();
        return;
      }
      // Measure from the last direction change so slow swipes count and tiny
      // trackpad reversals do not toggle the header repeatedly.
      const hidden = bar.hasAttribute("data-retracted");
      anchor = hidden ? Math.max(anchor, y) : Math.min(anchor, y);
      if (Math.abs(y - anchor) < (hidden ? 4 : 10)) return;
      bar.toggleAttribute("data-retracted", !hidden);
      anchor = y;
    }
    function onScroll() {
      if (!frame) frame = window.requestAnimationFrame(update);
    }
    reveal();
    bar.addEventListener("focusin", reveal);
    window.addEventListener("pageshow", reveal);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.cancelAnimationFrame(frame);
      bar.removeEventListener("focusin", reveal);
      window.removeEventListener("pageshow", reveal);
      window.removeEventListener("scroll", onScroll);
    };
  }, [path]);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 72rem)");
    const dismiss = () => {
      menu.current?.close();
      header.current.querySelectorAll(".nav-group[open]").forEach((group) => {
        group.open = false;
      });
    };
    desktop.addEventListener("change", dismiss);
    window.addEventListener("popstate", dismiss);
    return () => {
      desktop.removeEventListener("change", dismiss);
      window.removeEventListener("popstate", dismiss);
    };
  }, []);

  return (
    <header
      ref={header}
      className="site-header fixed inset-x-0 top-0 z-50 border-b border-line bg-surface"
    >
      <div className="container">
        <div className="site-bar flex items-center justify-between gap-2">
          <Brand />
          <nav aria-label="Principal" className="hidden min-w-0 min-[72rem]:block">
            <ul className="desktop-links">
              {nav.map((entry, index) => (
                <li key={entry.label + index}>
                  {entry.children ? (
                    <DesktopGroup entry={entry} current={current} />
                  ) : (
                    <Link href={entry.link} aria-current={current(entry.link)}>
                      {entry.label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </nav>
          <div className="flex shrink-0 items-center gap-2 min-[72rem]:gap-4 xl:gap-6">
            <TimerDock key={path} />
            <ThemeToggle className="theme-outside" />
            {signedIn ? (
              <Link href="/mi-cuenta" className="btn btn-primary btn-small">
                <Icon className="hidden min-[72rem]:block" name="user" size={19} />
                Mi cuenta
              </Link>
            ) : (
              <>
                <div className="hidden items-center gap-4 min-[72rem]:flex xl:gap-6">
                  <Link
                    href="/login"
                    className="inline-flex min-h-11 items-center gap-2 font-bold hover:text-secondary"
                  >
                    <Icon name="user" size={19} />
                    Iniciar sesión
                  </Link>
                  <Action size="small" variant="primary" href="/registro" icon={null}>
                    Crear cuenta
                  </Action>
                </div>
                <div className="min-[72rem]:hidden">
                  <Action size="small" href="/diagnostico" icon={null}>
                    Test gratis
                  </Action>
                </div>
              </>
            )}
            <div className="min-[72rem]:hidden">
              <button
                type="button"
                aria-controls="movil"
                aria-haspopup="dialog"
                aria-expanded={open}
                aria-label="Abrir menú"
                className="menu-toggle"
                onClick={showMenu}
              >
                <MenuGlyph />
              </button>
            </div>
          </div>
        </div>
      </div>
      <dialog
        ref={menu}
        id="movil"
        aria-label="Menú móvil"
        className="mobile-menu"
        onClose={() => {
          setOpen(false);
          setSubmenu(null);
        }}
        onCancel={(event) => {
          if (submenu !== null) {
            event.preventDefault();
            setSubmenu(null);
          }
        }}
        onClick={(event) => {
          if (event.target.closest("a")) event.currentTarget.close();
        }}
      >
        <div className="container">
          <div className="site-bar flex items-center justify-between border-b border-white/15">
            <Brand light />
            <ThemeToggle className="theme-in-menu ml-auto mr-2" />
            <button
              type="button"
              ref={closeButton}
              className="menu-toggle"
              aria-label="Cerrar menú"
              onClick={() => menu.current.close()}
            >
              <MenuGlyph />
            </button>
          </div>
        </div>
        <nav aria-label="Navegación móvil">
          <div className="container">
            <div className="mobile-menu__content">
              <div className="mobile-pages">
                <div className="mobile-page mobile-page--root" inert={submenu !== null}>
                  <Label light>Menú</Label>
                  <ul>
                    {mobileLinks.map((entry, index) =>
                      entry.children ? (
                        <li key={entry.label + index}>
                          <button
                            type="button"
                            aria-controls={"mobile-group-" + index}
                            aria-expanded={submenu === index}
                            data-current={entry.children.some((item) => current(item.link))}
                            onClick={(event) => {
                              parentButton.current = event.currentTarget;
                              setSubmenu(index);
                            }}
                          >
                            {entry.label}
                            <Icon name="chevron" size={20} />
                          </button>
                        </li>
                      ) : (
                        <MobileLink key={entry.link + index} item={entry} current={current} />
                      ),
                    )}
                  </ul>
                </div>
                {mobileLinks.map((entry, index) =>
                  entry.children ? (
                    <div
                      className="mobile-page"
                      key={entry.label + index}
                      id={"mobile-group-" + index}
                      inert={submenu !== index}
                    >
                      <button
                        type="button"
                        ref={submenu === index ? backButton : null}
                        className="mobile-back"
                        onClick={() => setSubmenu(null)}
                      >
                        <Icon name="back" size={18} />
                        Menú
                      </button>
                      <h2 id={"mobile-title-" + index}>{entry.label}</h2>
                      <ul aria-labelledby={"mobile-title-" + index}>
                        {entry.children.map((item, i) => (
                          <MobileLink key={item.link + i} item={item} current={current} />
                        ))}
                      </ul>
                    </div>
                  ) : null,
                )}
              </div>
              <div className="mobile-menu__actions">
                <Action variant="gold" href={signedIn ? "/mi-cuenta" : "/diagnostico"} size="large">
                  {signedIn ? "Mi cuenta" : "Probar un test gratis"}
                </Action>
                <div className="flex items-center justify-center gap-4 font-semibold">
                  <Link
                    href={signedIn ? "/mi-cuenta/progreso" : "/login"}
                    className="inline-flex min-h-11 items-center gap-2"
                  >
                    <Icon name={signedIn ? "chart" : "user"} size={18} />
                    {signedIn ? "Mi progreso" : "Iniciar sesión"}
                  </Link>
                  {!signedIn && (
                    <>
                      <span className="h-4 w-px bg-white/30" aria-hidden="true" />
                      <Link className="inline-flex min-h-11 items-center" href="/registro">
                        Crear cuenta
                      </Link>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </nav>
      </dialog>
    </header>
  );
}
