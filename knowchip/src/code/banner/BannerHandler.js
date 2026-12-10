export function runBannerHandler() {

    const buttonKeys = new WeakMap();
    let nextId = 1;
    function getButtonAccessKey(button) {
        if (!buttonKeys.has(button)) {
            buttonKeys.set(button, `btn_${nextId++}`);
        }
        return buttonKeys.get(button);
    }

    function determineButtonToClick(buttonList) {
        const scoresForDetection = {
            'reject': 10,
            'cancel': 0,
            'pay' : -500,
            'subscription': -500,
            'paid': -500,
            'purchase': -500,
            'continue': 10,
            'accept': -10,
            'save preferences': 50,
            'options': 10,

        }
        const scores = {}
        buttonList.forEach(button => {
            let buttonScore = 0;
            if (button.checkVisibility()) {
                const text = button.textContent;
                for (const [key, value] of Object.entries(scoresForDetection)) {
                    if (text.toLowerCase().includes(key)) {
                        buttonScore += value;
                    }
                }
                const buttonAccess = getButtonAccessKey(button)
                scores[buttonAccess] = buttonScore;
            }
        });
        let maxScore = -Infinity;
        let maxId= "";
        for (const [key, value] of Object.entries(scores)) {
            if (value > maxScore) {
                maxScore = value;
                maxId = key;
            }
        }
        if (maxId.length > 0) {
            const button = buttonList.find(button => {
                const buttonAccess = getButtonAccessKey(button);
                return buttonAccess === maxId;
            });
            return {
                button: button,
                score: maxScore
            }
        }
        return {
            button: null,
            score: -1
        }
    }

    function querySelectorAllDeep(selector, root = document) {
        const results = Array.from(root.querySelectorAll(selector));
        for (const element of root.querySelectorAll('*')) {
            if (element.shadowRoot) {
                results.push(...querySelectorAllDeep(selector, element.shadowRoot));
            }
        }
        return results;
    }

    const CONSENT_CONTEXT_REGEX = /\b(cookie|cookies|consent|gdpr|privacy|legitimate interest|vendors|partners|preferences)\b/i;

    function isInsideConsentContext(button) {
        if (window.self !== window.top && CONSENT_CONTEXT_REGEX.test(document.body?.innerText || '')) {
            return true;
        }

        let current = button.parentElement || button.getRootNode()?.host;
        let depth = 0;
        let maxDepth = 8;
        while (current && current !== document.body && depth < maxDepth) {
            const text = current.innerText || '';
            if (text.length > 20 && text.length < 12000 && CONSENT_CONTEXT_REGEX.test(text)) {
                return true;
            }
            current = current.parentNode || current.getRootNode()?.host;
            depth++;
        }
        return false;
    }

    const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

    async function handle() {
        let attempts = 0;
        const maxAttempts = 3;
        console.log("Handle ran!");
        try {
            while (attempts < maxAttempts) {
                const allClickable = querySelectorAllDeep(
                    'button, [role="button"], input[type="button"], input[type="submit"], a'
                ).filter(el => el.checkVisibility());
                console.log(`Clickable: `, allClickable);
                const allInEnvironment = allClickable.filter(el => isInsideConsentContext(el));
                console.log(`InEnvironment: `, allInEnvironment);
                if (!allClickable.length) {
                    break;
                }

                const {button, score} = determineButtonToClick(allInEnvironment);
                if (!button || score <= 0) {
                    break;
                }

                console.log("Selected button!", button.textContent, "with score: ", score);
                button.click();
                await delay(500);
                attempts++;
            }
            return {
                success: attempts > 0 && attempts < maxAttempts,
                attempts: attempts,
            };
        } catch (e) {
            console.error(e);
            return {
                success: false,
                attempts: attempts,
            }
        }
    }
    return handle();
}
