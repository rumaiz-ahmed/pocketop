// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Pocketop Browser: our own tabbed browser shell. The rendering engine is the system's
//! WebView2 (the same engine Edge uses); the window, tabs, address bar and rules are ours.
//!
//! The browser is a window inside the Pocketop desktop. Its toolbar and tab strip are our own
//! HTML (in the shell's window manager); each tab is a native child webview of the main window,
//! placed over the browser window's page area. Tab webviews load remote pages and are given no
//! IPC capability, so a web page can never call Pocketop commands. Only `http` and `https`
//! addresses are allowed.

use serde::Serialize;
use std::collections::BTreeMap;
use std::sync::Mutex;
use tauri::webview::{NewWindowResponse, WebviewBuilder};
use tauri::{
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Url, Webview, WebviewUrl, Window,
};

const MAIN: &str = "main";
/// A page can ask for new windows in a loop; each tab is a whole web view, so cap them.
const MAX_TABS: usize = 12;
const HOME: &str = "https://duckduckgo.com/";
const SEARCH: &str = "https://duckduckgo.com/?q=";

struct Tab {
    webview: Webview,
}

#[derive(Default)]
pub struct BrowserState {
    rect: Mutex<Rect>,
    tabs: Mutex<BTreeMap<u32, Tab>>,
    active: Mutex<Option<u32>>,
    next: Mutex<u32>,
}

/// Where the page area is inside the main window, in logical pixels, and whether to show it.
#[derive(Clone, Copy)]
struct Rect {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
    visible: bool,
}

impl Default for Rect {
    fn default() -> Self {
        Rect {
            x: 0.0,
            y: 0.0,
            w: 800.0,
            h: 500.0,
            visible: false,
        }
    }
}

#[derive(Serialize, Clone)]
struct TabEvent {
    id: u32,
    url: Option<String>,
    title: Option<String>,
    loading: Option<bool>,
}

/// Turn what the user typed into a safe address. A bare word or phrase becomes a search.
pub fn normalize(input: &str) -> Result<Url, String> {
    let t = input.trim();
    if t.is_empty() {
        return Url::parse(HOME).map_err(|e| e.to_string());
    }
    let has_scheme = t.contains("://");
    let url = if has_scheme {
        Url::parse(t).map_err(|_| "That is not a valid address.".to_string())?
    } else if !t.contains(char::is_whitespace) && (t.contains('.') || t.starts_with("localhost")) {
        Url::parse(&format!("https://{t}"))
            .map_err(|_| "That is not a valid address.".to_string())?
    } else {
        let mut u = Url::parse(SEARCH).map_err(|e| e.to_string())?;
        u.set_query(Some(&format!("q={}", urlencode(t))));
        u
    };
    allowed(&url)
        .then_some(url)
        .ok_or_else(|| "Only web addresses (http and https) can be opened.".to_string())
}

fn allowed(url: &Url) -> bool {
    matches!(url.scheme(), "http" | "https") && url.host_str().is_some_and(|h| !is_app_host(h))
}

/// Tauri serves Pocketop's own pages and IPC from these hosts on Windows. No tab may load them.
fn is_app_host(host: &str) -> bool {
    let h = host.trim_end_matches('.').to_ascii_lowercase();
    ["tauri.localhost", "ipc.localhost", "asset.localhost"]
        .iter()
        .any(|app| h == *app || h.ends_with(&format!(".{app}")))
}

fn urlencode(s: &str) -> String {
    let mut out = String::new();
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char)
            }
            b' ' => out.push('+'),
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

fn main_window(app: &AppHandle) -> Result<Window, String> {
    app.get_window(MAIN)
        .ok_or_else(|| "The desktop is not ready.".to_string())
}

/// Place the active tab over the page area; hide the others (and all when not visible).
fn layout(app: &AppHandle) {
    let st = app.state::<BrowserState>();
    let r = *st.rect.lock().unwrap();
    let active = *st.active.lock().unwrap();
    for (id, tab) in st.tabs.lock().unwrap().iter() {
        if r.visible && Some(*id) == active {
            let _ = tab.webview.set_position(LogicalPosition::new(r.x, r.y));
            let _ = tab
                .webview
                .set_size(LogicalSize::new(r.w.max(1.0), r.h.max(1.0)));
            let _ = tab.webview.show();
        } else {
            let _ = tab.webview.hide();
        }
    }
}

/// The shell reports where the browser window's page area is, whenever it moves or resizes.
#[tauri::command]
pub async fn browser_bounds(
    app: AppHandle,
    x: f64,
    y: f64,
    w: f64,
    h: f64,
    visible: bool,
) -> Result<(), String> {
    *app.state::<BrowserState>().rect.lock().unwrap() = Rect {
        x,
        y,
        w,
        h,
        visible,
    };
    layout(&app);
    Ok(())
}

/// On Windows every webview of the app must share one WebView2 environment. Creating a second
/// environment for the same profile fails with HRESULT 0x8007139F ("not in the correct state"),
/// so the browser's webviews borrow the environment of the main shell window.
#[cfg(windows)]
fn shared_environment(
    app: &AppHandle,
) -> Option<webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Environment> {
    use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Environment;
    /// WebView2 environments are free-threaded COM objects, and Tauri itself moves them between
    /// threads inside webview builders; the wrapper only lets us hand one back through a channel.
    struct Env(ICoreWebView2Environment);
    // SAFETY: see above.
    unsafe impl Send for Env {}

    let main = app.get_webview("main")?;
    let (tx, rx) = std::sync::mpsc::channel();
    main.with_webview(move |pw| {
        let _ = tx.send(Env(pw.environment()));
    })
    .ok()?;
    rx.recv_timeout(std::time::Duration::from_secs(5))
        .ok()
        .map(|e| e.0)
}

fn emit(app: &AppHandle, ev: TabEvent) {
    let _ = app.emit("browser-tab", ev);
}

fn add_tab(app: &AppHandle, url: Url) -> Result<u32, String> {
    let window = main_window(app)?;
    let st = app.state::<BrowserState>();
    if st.tabs.lock().unwrap().len() >= MAX_TABS {
        return Err("Too many tabs are open. Close one first.".into());
    }
    let r = *st.rect.lock().unwrap();
    let id = {
        let mut n = st.next.lock().unwrap();
        *n += 1;
        *n
    };
    let nav_app = app.clone();
    let load_app = app.clone();
    let new_app = app.clone();
    let title_app = app.clone();
    let mut builder = WebviewBuilder::new(format!("tab-{id}"), WebviewUrl::External(url))
        // Private mode: cookies, history and cache stay in memory, not on the drive.
        .incognito(true)
        .on_navigation(move |u| {
            if !allowed(u) && u.as_str() != "about:blank" {
                return false;
            }
            emit(
                &nav_app,
                TabEvent {
                    id,
                    url: Some(u.to_string()),
                    title: None,
                    loading: Some(true),
                },
            );
            true
        })
        .on_page_load(move |_wv, payload| {
            let loading = matches!(payload.event(), tauri::webview::PageLoadEvent::Started);
            emit(
                &load_app,
                TabEvent {
                    id,
                    url: Some(payload.url().to_string()),
                    title: None,
                    loading: Some(loading),
                },
            );
        })
        .on_document_title_changed(move |_wv, title| {
            emit(
                &title_app,
                TabEvent {
                    id,
                    url: None,
                    title: Some(title),
                    loading: None,
                },
            );
        })
        .on_new_window(move |u, _features| {
            // Links that want a new window become a new tab.
            if allowed(&u) {
                let app = new_app.clone();
                tauri::async_runtime::spawn(async move {
                    if let Ok(nid) = add_tab(&app, u) {
                        let _ = switch(&app, nid);
                    }
                });
            }
            NewWindowResponse::Deny
        });
    #[cfg(windows)]
    if let Some(env) = shared_environment(app) {
        builder = builder.with_environment(env);
    }
    let webview = window
        .add_child(
            builder,
            LogicalPosition::new(r.x, r.y),
            LogicalSize::new(r.w.max(1.0), r.h.max(1.0)),
        )
        .map_err(|e| e.to_string())?;
    st.tabs.lock().unwrap().insert(id, Tab { webview });
    emit(
        app,
        TabEvent {
            id,
            url: None,
            title: None,
            loading: Some(true),
        },
    );
    Ok(id)
}

fn switch(app: &AppHandle, id: u32) -> Result<(), String> {
    let st = app.state::<BrowserState>();
    if !st.tabs.lock().unwrap().contains_key(&id) {
        return Err("That tab is closed.".into());
    }
    *st.active.lock().unwrap() = Some(id);
    layout(app);
    let _ = app.emit("browser-active", id);
    Ok(())
}

#[tauri::command]
pub async fn browser_new_tab(app: AppHandle, address: Option<String>) -> Result<u32, String> {
    let url = normalize(address.as_deref().unwrap_or(""))?;
    let id = add_tab(&app, url)?;
    switch(&app, id)?;
    Ok(id)
}

#[tauri::command]
pub async fn browser_switch(app: AppHandle, id: u32) -> Result<(), String> {
    switch(&app, id)
}

#[tauri::command]
pub async fn browser_close_tab(app: AppHandle, id: u32) -> Result<(), String> {
    let st = app.state::<BrowserState>();
    let removed = st.tabs.lock().unwrap().remove(&id);
    if let Some(tab) = removed {
        let _ = tab.webview.close();
        let _ = app.emit("browser-gone", id);
    }
    let next = {
        let mut active = st.active.lock().unwrap();
        if *active == Some(id) {
            *active = st.tabs.lock().unwrap().keys().next_back().copied();
        }
        *active
    };
    match next {
        Some(n) => switch(&app, n),
        None => {
            layout(&app);
            Ok(())
        }
    }
}

fn active_webview(app: &AppHandle) -> Result<Webview, String> {
    let st = app.state::<BrowserState>();
    let id = (*st.active.lock().unwrap()).ok_or("No tab is open.")?;
    let tabs = st.tabs.lock().unwrap();
    tabs.get(&id)
        .map(|t| t.webview.clone())
        .ok_or_else(|| "No tab is open.".to_string())
}

#[tauri::command]
pub async fn browser_go(app: AppHandle, address: String) -> Result<(), String> {
    let url = normalize(&address)?;
    active_webview(&app)?
        .navigate(url)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn browser_nav(app: AppHandle, action: String) -> Result<(), String> {
    let wv = active_webview(&app)?;
    let js = match action.as_str() {
        "back" => "history.back()",
        "forward" => "history.forward()",
        "reload" => "location.reload()",
        _ => return Err("Unknown action.".into()),
    };
    wv.eval(js).map_err(|e| e.to_string())
}

/// Close every tab. Called when the browser window closes, the workspace locks, and on exit.
pub fn close_all(app: &AppHandle) {
    let st = app.state::<BrowserState>();
    let tabs = std::mem::take(&mut *st.tabs.lock().unwrap());
    for tab in tabs.values() {
        let _ = tab.webview.close();
    }
    *st.active.lock().unwrap() = None;
}

#[tauri::command]
pub async fn browser_close_all(app: AppHandle) -> Result<(), String> {
    close_all(&app);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::normalize;

    #[test]
    fn addresses_become_urls_and_words_become_searches() {
        assert_eq!(
            normalize("https://example.com/a").unwrap().as_str(),
            "https://example.com/a"
        );
        assert_eq!(
            normalize("example.com").unwrap().as_str(),
            "https://example.com/"
        );
        assert!(normalize("rust ownership")
            .unwrap()
            .as_str()
            .starts_with("https://duckduckgo.com/?q=rust+ownership"));
        assert_eq!(normalize("").unwrap().as_str(), "https://duckduckgo.com/");
    }

    #[test]
    fn only_http_and_https_are_allowed() {
        assert!(normalize("file:///C:/Windows/win.ini").is_err());
        assert!(
            normalize("javascript:alert(1)").is_ok(),
            "no scheme separator: treated as a search, not a script"
        );
        assert!(normalize("javascript://x/%0aalert(1)").is_err());
        assert!(normalize("tauri://localhost").is_err());
        assert!(normalize("ftp://example.com").is_err());
    }

    #[test]
    fn pocketops_own_origins_are_refused() {
        for bad in [
            "http://tauri.localhost/",
            "https://TAURI.localhost./x",
            "http://ipc.localhost/",
            "http://a.asset.localhost/",
        ] {
            assert!(normalize(bad).is_err(), "{bad}");
        }
        assert!(normalize("http://localhost:3000").is_ok());
    }

    #[test]
    fn search_terms_are_encoded() {
        let u = normalize("a&b=c d").unwrap();
        assert_eq!(u.query(), Some("q=a%26b%3Dc+d"));
    }
}
