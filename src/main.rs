fn main() {
    let mut args = std::env::args().skip(1);
    let path = match args.next().as_deref() {
        Some("setup") | Some("scan") | None => args.next().unwrap_or(".".into()),
        Some("--help") => {
            println!("hatchdesk setup [folder] [--json]");
            return;
        }
        Some(p) => p.into(),
    };
    let json = std::env::args().any(|a| a == "--json");
    let report = hatchdesk::scan(std::path::Path::new(if path == "--json" {
        "."
    } else {
        &path
    }))
    .unwrap_or_else(|e| {
        eprintln!("{e}");
        std::process::exit(2)
    });
    let steps = report["steps"].as_array().unwrap();
    if json {
        println!("{report}")
    } else {
        println!("HATCH  {}", report["path"]);
        for c in report["checks"].as_array().unwrap() {
            println!(
                "{}  {:20} {}",
                if c["ok"] == true { "OK" } else { "!!" },
                c["name"].as_str().unwrap(),
                c["detail"].as_str().unwrap()
            )
        }
        for c in report["suggestions"].as_array().unwrap() {
            println!(
                "Optional  {}  {}",
                c["name"].as_str().unwrap(),
                c["detail"].as_str().unwrap()
            );
        }
        for s in steps {
            println!(
                "> {}  {}",
                s["title"].as_str().unwrap(),
                s["command"].as_str().unwrap()
            )
        }
    }
    if !steps.is_empty() {
        std::process::exit(1)
    }
}
