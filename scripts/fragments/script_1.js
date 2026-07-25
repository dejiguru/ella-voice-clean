
        // Override alert with custom toast
        window.alert = function(message) {
            if (typeof showToast === 'function') {
                showToast(message, 'info');
            } else {
                console.log('Alert:', message);
            }
        };

        // UI State Management-flash initializer
        if (localStorage.getItem('theme') === 'dark' || (!('theme' in localStorage) && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
            document.documentElement.classList.add('dark');
        } else {
            document.documentElement.classList.remove('dark');
        }
    