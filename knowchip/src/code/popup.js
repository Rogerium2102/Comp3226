import {getAllCookies} from "./Storage/CookieHandler.js";

export async function dumpCookies(){
    alert('Dumping cookies to console');
    const cookies = await getAllCookies();
    cookies.forEach((cookie) => {
        console.log(cookie.domain);
    });
}

export function confirmAction(message) {
    return new Promise(resolve => {
        const dialog = document.getElementById("confirm-dialog");
        const msgEl = document.getElementById('dialog-message');
        const confirmButton = document.getElementById("dialog-confirm");
        const cancelButton = document.getElementById("dialog-cancel");

        msgEl.textContent = message;
        dialog.showModal();

        const cleanup = (result) => {
            dialog.close();
            confirmButton.removeEventListener("click", onConfirm);
            cancelButton.removeEventListener("click", onCancel);
            dialog.removeEventListener("cancel", onCancel);
            resolve(result);
        };

        const onConfirm = () => cleanup(true);
        const onCancel = () => cleanup(false);

        confirmButton.addEventListener("click", onConfirm);
        cancelButton.addEventListener("click", onCancel);
        dialog.addEventListener("cancel", onCancel);
    });
}