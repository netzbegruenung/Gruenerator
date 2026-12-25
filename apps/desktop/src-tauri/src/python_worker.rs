//! The Content-Security-Policy of the Python worker (`pythonInterpreter.worker.ts` in
//! apps/web). A dedicated worker enforces the policy of its own response, and Tauri only
//! sends one with HTML. On the web nginx does this (apps/web/Dockerfile).
//! `pythonInterpreterCsp.vitest.ts` keeps the file name and both policies in step.

use std::borrow::Cow;
use tauri::http::{header::CONTENT_SECURITY_POLICY, HeaderValue, Request, Response};

/// Network only for the runtime in the app and the wheels on the web server.
/// `http://tauri.localhost` is the app's origin on Windows.
const POLICY: &str = "default-src 'none'; \
    script-src tauri://localhost/pyodide/ http://tauri.localhost/pyodide/ 'wasm-unsafe-eval'; \
    connect-src tauri://localhost/pyodide/ http://tauri.localhost/pyodide/ https://gruenerator.eu/pyodide/";

fn is_python_worker(path: &str) -> bool {
    path.starts_with("/assets/pythonInterpreter.worker-") && path.ends_with(".js")
}

/// For `on_web_resource_request` of the main window.
pub fn add_policy(request: Request<Vec<u8>>, response: &mut Response<Cow<'static, [u8]>>) {
    if is_python_worker(request.uri().path()) {
        response
            .headers_mut()
            .insert(CONTENT_SECURITY_POLICY, HeaderValue::from_static(POLICY));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn policy_of(url: &str) -> Option<String> {
        let request = Request::builder().uri(url).body(Vec::new()).unwrap();
        let mut response = Response::new(Cow::Borrowed(&[][..]));
        add_policy(request, &mut response);
        let policy = response.headers().get(CONTENT_SECURITY_POLICY)?;
        Some(policy.to_str().unwrap().to_owned())
    }

    #[test]
    fn restricts_the_python_worker() {
        for query in ["", "?worker_file&type=module"] {
            let url = format!("tauri://localhost/assets/pythonInterpreter.worker-DojKVyVI.js{query}");
            assert_eq!(policy_of(&url).as_deref(), Some(POLICY));
        }
    }

    #[test]
    fn leaves_everything_else_alone() {
        for path in ["index.html", "assets/js/index-CXRNx4dz.js", "pyodide/pyodide.asm.mjs"] {
            assert_eq!(policy_of(&format!("tauri://localhost/{path}")), None);
        }
    }
}
