// The companion reacts only to its own button. No native bridge, save, polling or network request.
const home = document.querySelector('.pet-home');
const pet = home?.querySelector('button');
const status = home?.querySelector('[role="status"]');

if (home && pet && status) {
  let quietAt;
  pet.addEventListener('click', () => {
    home.dataset.greeting = 'yes';
    status.textContent = '덱코가 인사해요!';
    clearTimeout(quietAt);
    quietAt = setTimeout(() => {
      delete home.dataset.greeting;
      status.textContent = '';
    }, 1100);
  });
}
