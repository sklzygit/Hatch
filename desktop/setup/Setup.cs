using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Text;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Markup;
using System.Windows.Threading;

namespace HatchSetup {
    sealed class Setup {
        static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
        static string FileName(string name) { return Path.Combine(Root, name); }
        static bool Has(string name) { return File.Exists(FileName(name)); }
        static void Signal(string name, string value) {
            string file = FileName(name);
            File.WriteAllText(file+".new", value, new UnicodeEncoding(false,false));
            File.Move(file+".new",file);
        }
        readonly Window window;
        readonly Bird bird = new Bird();
        readonly DispatcherTimer timer = new DispatcherTimer();
        readonly Stopwatch clock = Stopwatch.StartNew();
        readonly Button primary, secondary, close, browse;
        readonly TextBlock heading, description;
        readonly TextBox folder;
        readonly CheckBox shortcut;
        readonly StackPanel options;
        readonly ProgressBar progress;
        readonly Process parent;
        readonly bool existing;
        bool committed, complete, preparing;
        int attempt;
        double position, doneAt, last;
        T Find<T>(string name) where T:class { return (T)window.FindName(name); }

        Setup(Process owner) {
            parent=owner;
            using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream("Setup.xaml"))
                window=(Window)XamlReader.Load(stream);
            Find<ContentControl>("Art").Content=bird;
            primary=Find<Button>("Primary");
            secondary=Find<Button>("Secondary");
            close=Find<Button>("CloseButton");
            browse=Find<Button>("Browse");
            heading=Find<TextBlock>("Heading");
            description=Find<TextBlock>("Description");
            folder=Find<TextBox>("Folder");
            shortcut=Find<CheckBox>("Shortcut");
            options=Find<StackPanel>("Options");
            progress=Find<ProgressBar>("Progress");
            folder.Text=File.ReadAllText(FileName("initial"),Encoding.Unicode);
            existing=File.Exists(Path.Combine(folder.Text,"hatchdesk-desktop.exe"));
            if(existing) {
                heading.Text="Update Hatch";
                description.Text="Your Library and settings will stay in place.";
                primary.Content="Update Hatch";
                browse.Visibility=Visibility.Collapsed;
                shortcut.IsChecked=File.Exists(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),"Hatch.lnk"));
                shortcut.Content="Add a desktop shortcut if missing";
            }
            Find<TextBlock>("DragArea").MouseLeftButtonDown+=(s,e)=>window.DragMove();
            close.Click+=(s,e)=>window.Close();
            window.PreviewKeyDown+=(s,e)=>{if(e.Key==Key.Escape)window.Close();};
            window.Closing+=(s,e)=>{if(committed && !complete && !parent.HasExited && !Has("failed"))e.Cancel=true;};
            browse.Click+=(s,e)=>{
                using(var choice=new System.Windows.Forms.FolderBrowserDialog()){
                    choice.Description="Choose a parent folder. Hatch will use its own subfolder.";
                    if(choice.ShowDialog()==System.Windows.Forms.DialogResult.OK)
                        folder.Text=Path.Combine(choice.SelectedPath,"Hatch");
                }
            };
            secondary.Click+=(s,e)=>{
                if(complete){window.Close();return;}
                if(preparing){Reset();return;}
                options.Visibility=options.IsVisible?Visibility.Collapsed:Visibility.Visible;
                secondary.Content=options.IsVisible?"Hide options  ⌃":"Installation options  ⌄";
                window.UpdateLayout();
                var area=SystemParameters.WorkArea;
                if(window.Left>=area.Left && window.Left<area.Right)
                    window.Top=Math.Max(area.Top,Math.Min(window.Top,area.Bottom-window.ActualHeight));
            };
            primary.Click+=(s,e)=>{
                if(complete){Signal("launch","");window.Close();return;}
                if(preparing || committed)return;
                if(IsRunning()){
                    description.Text="Quit Hatch from the tray, then try again. Your projects may still be running.";
                    return;
                }
                if(folder.Text.Length>220 || folder.Text.StartsWith(@"\\") ||
                   !Path.IsPathRooted(folder.Text)){
                    description.Text="Choose another local folder with room for a new Hatch subfolder.";
                    return;
                }
                preparing=true;
                options.Visibility=primary.Visibility=Visibility.Collapsed;
                secondary.Content="Cancel";
                progress.Visibility=Visibility.Visible;
                heading.Text=existing?"Updating Hatch":"Installing Hatch";
                description.Text="Preparing setup…";
                // Check write access on a worker before allowing NSIS to commit.
                string destination=folder.Text;
                int request=++attempt;
                System.Threading.Tasks.Task.Run(()=>CheckDestination(destination,request));
            };
            timer.Interval=TimeSpan.FromMilliseconds(25);
            timer.Tick+=(s,e)=>Tick();
            window.ContentRendered+=(s,e)=>{
                if(timer.IsEnabled)return;
                Signal("ready",Process.GetCurrentProcess().Id.ToString());
                timer.Start();
            };
        }
        void Reset() {
            attempt++;
            preparing=false;
            heading.Text=existing?"Update Hatch":"Install Hatch";
            primary.Visibility=Visibility.Visible;
            secondary.Content="Installation options  ⌄";
            description.Text=existing?"Your Library and settings will stay in place.":"Open GitHub projects on Windows.";
            progress.Visibility=Visibility.Collapsed;
            position=0;
        }
        bool IsRunning() {
            string app=Path.Combine(folder.Text,"hatchdesk-desktop.exe");
            foreach(var process in Process.GetProcessesByName("hatchdesk-desktop")){
                using(process){
                    try {
                        if(string.Equals(process.MainModule.FileName,app,StringComparison.OrdinalIgnoreCase))return true;
                    } catch(InvalidOperationException) {} // The process exited.
                    catch(System.ComponentModel.Win32Exception) {return true;}
                }
            }
            return false;
        }
        void CheckDestination(string path, int request) {
            string problem=null;
            try {
                string directory=Directory.Exists(path)?path:Path.GetDirectoryName(path);
                if(!existing && Directory.Exists(path) && Directory.GetFileSystemEntries(path).Length!=0)
                    problem="That Hatch folder already contains files. Choose another location.";
                else using(new FileStream(Path.Combine(directory,Path.GetRandomFileName()),FileMode.CreateNew,
                    FileAccess.Write,FileShare.None,4096,FileOptions.DeleteOnClose)) {}
            } catch(Exception) {
                problem="Can’t write to this folder. Check permissions and try again.";
            }
            window.Dispatcher.Invoke(()=>{
                if(!preparing || !window.IsVisible || request!=attempt)return;
                if(problem!=null){Reset();description.Text=problem;return;}
                Signal("destination",path);
                if(shortcut.IsChecked==true)Signal("desktop","");
                Signal("begin","");
                committed=true;
                preparing=false;
                close.IsEnabled=false;
                secondary.Visibility=Visibility.Hidden;
            });
        }
        void Tick() {
            double now=clock.Elapsed.TotalSeconds;
            double delta=Math.Min(.1,now-last);
            last=now;
            if(parent.HasExited || Has("failed")){
                committed=false;
                window.Close();
                return;
            }
            if(committed && !complete){
                bool done=Has("done"), files=Has("files"), links=Has("links");
                string text=links?"Adding shortcuts…":files?"Installing files…":"Checking Windows components…";
                if(description.Text!=text)description.Text=text;
                if(done){
                    complete=true;
                    close.IsEnabled=true;
                    heading.Text="Hatch is ready";
                    description.Text="You’re all set.";
                    primary.Content="Open Hatch";
                    secondary.Content="Close";
                    progress.Visibility=Visibility.Collapsed;
                    primary.Visibility=secondary.Visibility=Visibility.Visible;
                }
                // The UI is usable immediately. The illustration can finish independently.
            }
            double goal=complete?1:committed?(Has("links")?.93:Has("files")?.69:.36):preparing?.14:0;
            position=Math.Min(goal,position+delta*.76);
            if(position>=1 && doneAt==0)doneAt=now;
            bird.Frame(position,now,doneAt==0?0:now-doneAt);
            if(doneAt>0 && now-doneAt>1)timer.Interval=TimeSpan.FromMilliseconds(300);
        }
        [STAThread]
        public static int Main(string[] args) {
            try {
                using(var process=Process.GetProcessById(int.Parse(args[0]))) {
                    var setup=new Setup(process);
                    setup.window.ShowDialog();
                    setup.timer.Stop();
                }
                return 0;
            } catch(Exception){return 1;}
        }
    }
}
