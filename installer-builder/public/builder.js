(function () {
  'use strict';

  var form = document.getElementById('buildForm');
  var button = document.getElementById('buildButton');
  var status = document.getElementById('status');

  function say(text, ok) {
    status.textContent = text;
    status.className = 'status' + (ok === true ? ' ok' : ok === false ? ' error' : '');
  }

  function readImage(file) {
    return new Promise(function (resolve, reject) {
      if (!file) return resolve('');
      var reader = new FileReader();
      reader.onload = function () {
        var result = String(reader.result);
        // keep PNG only, re-encode other formats is not needed — stub loads PNG
        resolve(result.indexOf('data:image/png') === 0 ? result : '');
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    button.disabled = true;
    say('Сжимаю файлы... это может занять несколько минут.');

    readImage(document.getElementById('cover').files[0]).then(function (coverDataUrl) {
      return fetch('/api/build', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: document.getElementById('title').value,
          description: document.getElementById('description').value,
          coverDataUrl: coverDataUrl,
          folderPath: document.getElementById('folderPath').value,
          outputName: document.getElementById('outputName').value
        })
      });
    }).then(function (res) { return res.json(); }).then(function (data) {
      if (data.error) throw new Error(data.error);
      var mb = function (n) { return (n / 1024 / 1024).toFixed(1) + ' МБ'; };
      say('Готово! ' + data.file + ' (' + mb(data.size) + '). ', true);
      var link = document.createElement('a');
      link.href = data.url;
      link.textContent = 'Скачать установщик';
      status.appendChild(link);
    }).catch(function (err) {
      say('Ошибка: ' + err.message, false);
    }).then(function () {
      button.disabled = false;
    });
  });
})();
