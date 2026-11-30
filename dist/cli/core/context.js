export const noPrompter = {
    interactive: false,
    confirm: () => Promise.reject(new Error('no terminal')),
};
