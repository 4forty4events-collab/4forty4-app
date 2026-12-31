// Native phones have their own alerts (push.js). The website's are in webPush.web.js.
export const alertState = async () => 'none';
export const turnOnAlerts = async () => 'none';
export const turnOffAlerts = async () => 'none';
export const refreshAlerts = async () => {};
export const onAlertPressed = () => () => {};
export const alertThatOpenedTheApp = async () => null;
