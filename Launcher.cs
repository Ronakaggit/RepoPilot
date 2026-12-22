using System;
using System.IO;
using System.Diagnostics;
using System.Reflection;
using System.Windows.Forms;
class RepoPilot {
  [STAThread]
  static int Main(string[] args) {
    bool test=args.Length==1 && args[0]=="--self-test";
    try {
      var folder=Path.Combine(Path.GetTempPath(),"RepoPilot-"+Guid.NewGuid().ToString("N"));
      Directory.CreateDirectory(folder);
      foreach(string name in new[]{"RepoPilot.html","checks.js","ui.js"}) {
        using(var source=Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
        using(var dest=new FileStream(Path.Combine(folder,name),FileMode.CreateNew)) {
          source.CopyTo(dest);
          if(dest.Length<100) throw new IOException();
        }
      }
      if(test){
        foreach(string name in new[]{"RepoPilot.html","checks.js","ui.js"}) File.Delete(Path.Combine(folder,name));
        Directory.Delete(folder);
      } else Process.Start(new ProcessStartInfo(Path.Combine(folder,"RepoPilot.html")){UseShellExecute=true});
      return 0;
    } catch {
      if(!test) MessageBox.Show("Could not open RepoPilot. Check the temporary folder and default browser.");
      return 1;
    }
  }
}
