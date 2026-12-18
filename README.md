# echo

## Getting Started

### Prerequisites
#### Web
- [Node.js](https://nodejs.org/)
#### Native (Optional)
- [Rust](https://www.rust-lang.org/)
```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
```
- [Tauri CLI](https://crates.io/crates/tauri-cli)
```bash
cargo install tauri-cli
```
- [Other System Dependencies](https://tauri.app/start/prerequisites/)

### Installation

```bash
npm install
```

## Development Commands

```bash
npm run dev      # Start the dev server
npm run build    # Build for production
npm run start    # Preview the production build (port 4001)
```

### Running Native App

To start the native application in development mode:
```bash
npm run tauri dev
```

To build the native application for production:
```bash
npm run tauri build
```

To start the native mobile application in development mode:
```bash
npm run tauri ios dev
npm run tauri android dev
```

To build the native mobile application for production:
```bash
npm run tauri ios build
npm run tauri android build
```

## Learn More

- [Vite Documentation](https://vite.dev/guide/) - Next generation frontend tooling.
- [React Documentation](https://react.dev/) - The library for web and native user interfaces.
- [Tauri Documentation](https://tauri.app/learn/) - Framework for building tiny, fast binaries for desktop and mobile.

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
