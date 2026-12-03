/* The platform links and disclosure work without JavaScript. */
(function () {
  'use strict';
  var pickers = document.querySelectorAll('.tv-platform-picker');
  for (var index = 0; index < pickers.length; index += 1) {
    pickers[index].addEventListener('keydown', function (event) {
      if ((event.key !== 'Escape' && event.keyCode !== 27) || !this.open) return;
      this.open = false;
      event.preventDefault();
      event.stopPropagation();
      this.querySelector('summary').focus();
    });
  }
}());
