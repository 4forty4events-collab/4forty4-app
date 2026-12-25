// Native apps: calls need the WebRTC native module and a development build, which this
// build doesn't have. No call button is drawn and nothing rings. The web app has calls.
export function CallHost({ children }) { return children; }
