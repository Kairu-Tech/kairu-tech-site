const gallery = document.querySelector('.art');
const slides = [...gallery.querySelectorAll('figure')];
let index = 0;
gallery.querySelectorAll('button').forEach(button => {
  button.addEventListener('click', () => {
    slides[index].hidden = true;
    index = (index + Number(button.dataset.step) + slides.length) % slides.length;
    slides[index].hidden = false;
  });
});
