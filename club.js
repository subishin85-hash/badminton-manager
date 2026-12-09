(function (root) {
    const clubId = new URLSearchParams(location.search).get('club') || 'gangho';
    if (!/^[a-z0-9][a-z0-9-]{1,39}$/.test(clubId)) {
        document.documentElement.textContent = '클럽 주소가 올바르지 않습니다. club에는 영문 소문자·숫자·하이픈을 사용하세요.';
        throw new Error('Invalid club ID');
    }
    const prefix = `badminton:v2:${clubId}:`;
    const legacyKeys = ['courtCount','ganghoMemberList', 'selectedPlayers', 'ganghoCourtState', 'ganghoActiveCourts'];
    // The original keys remain intact. A marker prevents resurrection after a reset.
    if (clubId === 'gangho' && !localStorage.getItem(prefix + 'legacyCopied')) {
        const backup = {};
        legacyKeys.forEach(key => {
            const value = localStorage.getItem(key);
            if (value !== null) {
                backup[key] = value;
                if (localStorage.getItem(prefix + key) === null) localStorage.setItem(prefix + key, value);
            }
        });
        localStorage.setItem(prefix + 'legacyBackup', JSON.stringify(backup));
        localStorage.setItem(prefix + 'legacyCopied', 'true');
    }
    const storage = {
        getItem: key => localStorage.getItem(prefix + key),
        setItem: (key, value) => localStorage.setItem(prefix + key, value),
        removeItem: key => localStorage.removeItem(prefix + key)
    };
    function url(page, id = clubId) {
        const target = new URL(page, location.href);
        target.search = '';
        target.searchParams.set('club', id);
        return target.href;
    }
    function downloadBackup() {
        const data = {clubId, exportedAt: new Date().toISOString(), values: {}};
        legacyKeys.forEach(key => {data.values[key] = storage.getItem(key);});
        for (const key of ['legacyBackup','beforeServerLoad','recoverySnapshots']) data[key] = storage.getItem(key);
        const objectUrl = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], {type: 'application/json'}));
        const a = document.createElement('a');
        a.href = objectUrl; a.download = `badminton-${clubId}-${Date.now()}.json`; a.click();
        setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    }
    root.badmintonClub = {id: clubId, storage, url, downloadBackup};
})(window);
