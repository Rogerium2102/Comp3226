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
            'save preferences': 50,
            'save my choices': 50,
            'save selection': 50,
            'save settings': 50,
            'confirm my choices': 50,
            'confirm selected settings': 50,
            'confirm selection': 50,

            'reject all': 40,
            'reject optional': 40,
            'reject non-essential': 40,
            'decline all': 40,
            'decline optional': 40,
            'refuse all': 40,
            'deny all': 40,
            'only essential': 35,
            'essential only': 35,
            'essential cookies only': 35,
            'only necessary': 35,
            'necessary only': 35,
            'strictly necessary': 35,
            'use necessary cookies': 35,
            'continue without cookies': 35,
            'continue without accepting': 90,
            'continue without agreeing': 90,
            'do not accept': 90,
            'do not consent': 35,
            'reject': 25,
            'decline': 20,
            'no, thanks': 20,
            'no thanks': 20,

            'accept all': -100,
            'accept everything': -100,
            'accept cookies': -100,
            'allow all': -100,
            'continue with cookies': -100,
            'sounds good': -50,
            'accept': -50,
            'agree': -50,

            'pay': -500,
            'subscription': -500,
            'subscribe': -500,
            'paid': -500,
            'purchase': -500,
            '£': -500,
            '€': -500,
            '$': -500,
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
