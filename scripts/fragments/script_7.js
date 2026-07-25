
        (function() {
            const isDark = localStorage.getItem('darkMode') !== 'false';
            if (isDark) {
                document.body.classList.add('dark-mode');
            } else {
                document.body.classList.remove('dark-mode');
            }
        })();
    