using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Text;
using System.Text.Json;
using System.Windows.Forms;

namespace InstallerStub
{
    public partial class Form1 : Form
    {
        private string tempDir = "";
        private string installDir = "";
        private string? gameExe;
        private string payloadPath = "";

        public Form1()
        {
            Text = "Установка игры";
            Size = new Size(560, 460);
            StartPosition = FormStartPosition.CenterScreen;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            BackColor = Color.White;
            Font = new Font("Segoe UI", 9);

            var cover = new PictureBox
            {
                Location = new Point(20, 20),
                Size = new Size(200, 112),
                SizeMode = PictureBoxSizeMode.Zoom,
                BorderStyle = BorderStyle.FixedSingle
            };

            var titleLabel = new Label
            {
                Location = new Point(240, 20),
                Size = new Size(290, 40),
                Font = new Font("Segoe UI", 16, FontStyle.Bold),
                Text = "Игра"
            };

            var descLabel = new Label
            {
                Location = new Point(240, 62),
                Size = new Size(290, 70),
                ForeColor = Color.DimGray,
                Text = ""
            };

            var pathLabel = new Label
            {
                Location = new Point(20, 155),
                Size = new Size(500, 20),
                Text = "Папка установки:"
            };

            var pathBox = new TextBox
            {
                Location = new Point(20, 178),
                Size = new Size(380, 25),
                Text = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Games")
            };

            var browseButton = new Button { Location = new Point(410, 176), Size = new Size(120, 28), Text = "Обзор..." };
            var installButton = new Button { Location = new Point(20, 225), Size = new Size(150, 34), Text = "Установить", BackColor = Color.FromArgb(26, 95, 168), ForeColor = Color.White, FlatStyle = FlatStyle.Flat };
            var launchButton = new Button { Location = new Point(180, 225), Size = new Size(150, 34), Text = "Запустить игру", Enabled = false };
            var statusLabel = new Label { Location = new Point(20, 275), Size = new Size(500, 120), Text = "" };

            browseButton.Click += (s, e) =>
            {
                using var dialog = new FolderBrowserDialog();
                dialog.SelectedPath = pathBox.Text;
                if (dialog.ShowDialog() == DialogResult.OK) pathBox.Text = dialog.SelectedPath;
            };

            installButton.Click += (s, e) =>
            {
                installDir = pathBox.Text.Trim();
                if (string.IsNullOrEmpty(installDir))
                {
                    MessageBox.Show("Укажи папку установки.");
                    return;
                }
                try
                {
                    Directory.CreateDirectory(installDir);
                    statusLabel.Text = "Распаковка...";
                    statusLabel.Refresh();

                    var sevenZa = Path.Combine(tempDir, "7za.exe");
                    if (!File.Exists(payloadPath))
                    {
                        MessageBox.Show("Рядом с установщиком нет файла данных:\r\n" + payloadPath, "Ошибка");
                        return;
                    }
                    var psi = new ProcessStartInfo
                    {
                        FileName = sevenZa,
                        Arguments = "x \"" + payloadPath + "\" -o\"" + installDir + "\" -y -bso0 -bsp0",
                        UseShellExecute = false,
                        CreateNoWindow = true
                    };
                    using var process = Process.Start(psi);
                    process!.WaitForExit();
                    if (process.ExitCode != 0) throw new Exception("Ошибка распаковки (код " + process.ExitCode + ")");

                    gameExe = FindGameExe(installDir);
                    launchButton.Enabled = gameExe != null;
                    statusLabel.Text = "Готово! Игра установлена в:\r\n" + installDir;
                    MessageBox.Show("Игра установлена в:\r\n" + installDir, "Готово");
                }
                catch (Exception ex)
                {
                    statusLabel.Text = "Ошибка: " + ex.Message;
                    MessageBox.Show(ex.Message, "Ошибка установки");
                }
            };

            launchButton.Click += (s, e) =>
            {
                if (gameExe == null) return;
                Process.Start(new ProcessStartInfo(gameExe) { UseShellExecute = true, WorkingDirectory = Path.GetDirectoryName(gameExe)! });
            };

            Controls.Add(cover);
            Controls.Add(titleLabel);
            Controls.Add(descLabel);
            Controls.Add(pathLabel);
            Controls.Add(pathBox);
            Controls.Add(browseButton);
            Controls.Add(installButton);
            Controls.Add(launchButton);
            Controls.Add(statusLabel);

            Load += (s, e) =>
            {
                try
                {
                    ExtractPayload();
                    var metaPath = Path.Combine(tempDir, "metadata.json");
                    if (File.Exists(metaPath))
                    {
                        using var doc = JsonDocument.Parse(File.ReadAllText(metaPath));
                        var root = doc.RootElement;
                        if (root.TryGetProperty("title", out var t)) titleLabel.Text = t.GetString() ?? "Игра";
                        if (root.TryGetProperty("description", out var d)) descLabel.Text = d.GetString() ?? "";
                        Text = "Установка: " + titleLabel.Text;
                    }
                    var coverPath = Path.Combine(tempDir, "cover.png");
                    if (File.Exists(coverPath)) cover.Image = Image.FromFile(coverPath);
                    statusLabel.Text = "Файл данных должен лежать рядом с установщиком.\r\nНажми «Установить», чтобы распаковать игру.";
                }
                catch (Exception ex)
                {
                    statusLabel.Text = "Ошибка загрузки установщика: " + ex.Message;
                }
            };

            FormClosed += (s, e) =>
            {
                try { if (Directory.Exists(tempDir)) Directory.Delete(tempDir, true); } catch { }
            };
        }

        private void ExtractPayload()
        {
            // Tail: marker + 3 x Int64 lengths (7za.exe, metadata.json, cover.png)
            var marker = Encoding.ASCII.GetBytes("FGPAYLOAD");
            var tailSize = marker.Length + 24;
            var exe = File.ReadAllBytes(Application.ExecutablePath);
            if (exe.Length < tailSize) throw new Exception("Установщик повреждён.");

            var markerStart = exe.Length - tailSize;
            for (int i = 0; i < marker.Length; i++)
                if (exe[markerStart + i] != marker[i]) throw new Exception("Установщик повреждён.");

            var lengths = new long[3];
            for (int i = 0; i < 3; i++)
                lengths[i] = BitConverter.ToInt64(exe, markerStart + marker.Length + i * 8);

            long total = lengths.Sum();
            var dataStart = markerStart - (int)total;
            if (dataStart < 0 || total > exe.Length) throw new Exception("Установщик повреждён.");

            tempDir = Path.Combine(Path.GetTempPath(), "fg_setup_" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(tempDir);

            var names = new[] { "7za.exe", "metadata.json", "cover.png" };
            var offset = dataStart;
            for (int i = 0; i < 4; i++)
            {
                var size = (int)lengths[i];
                if (size < 0) throw new Exception("Установщик повреждён.");
                File.WriteAllBytes(Path.Combine(tempDir, names[i]), exe.Skip(offset).Take(size).ToArray());
                offset += size;
            }

            var exeDir = Path.GetDirectoryName(Application.ExecutablePath) ?? "";
            var baseName = Path.GetFileNameWithoutExtension(Application.ExecutablePath);
            payloadPath = Path.Combine(exeDir, baseName + ".data.7z");
        }

        private static string? FindGameExe(string dir)
        {
            try
            {
                foreach (var f in Directory.GetFiles(dir, "*.exe", SearchOption.AllDirectories))
                    if (!Path.GetFileName(f).Equals("7za.exe", StringComparison.OrdinalIgnoreCase))
                        return f;
            }
            catch { }
            return null;
        }
    }
}
