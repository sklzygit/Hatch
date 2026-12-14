using System;
using System.IO;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;

namespace HatchSetup {
    static class Driver {
        static readonly string Root = Environment.GetEnvironmentVariable("HATCH_FIXTURE");
        static int CheckFrames() {
            var art=new Bird();
            art.Measure(new Size(208,168));
            art.Arrange(new Rect(0,0,208,168));
            foreach(int scale in new[]{1,2}) {
                int width=208*scale, height=168*scale;
                var pixels=new byte[width*height*4];
                for(int i=0;i<=140;i++) {
                    art.Frame(Math.Min(1,i/100.0),i*.06,Math.Max(0,i-100)*.02);
                    art.UpdateLayout();
                    var frame=new RenderTargetBitmap(width,height,96*scale,96*scale,PixelFormats.Pbgra32);
                    frame.Render(art);
                    frame.CopyPixels(pixels,width*4,0);
                    int count=0;
                    for(int y=0;y<height;y++)for(int x=0;x<width;x++) {
                        if(pixels[4*(y*width+x)+3]==0)continue;
                        count++;
                        if(x<2 || y<2 || x>=width-2 || y>=height-2)return 2;
                    }
                    if(count<1000)return 3;
                    if(scale==1 && (i==70 || i==85 || i==140))Save(art,"frame-"+i);
                }
            }
            return 0;
        }
        static void Save(FrameworkElement control,string name){
            control.UpdateLayout();
            var bitmap=new RenderTargetBitmap((int)control.ActualWidth,(int)control.ActualHeight,96,96,PixelFormats.Pbgra32);
            bitmap.Render(control);
            var png=new PngBitmapEncoder();
            png.Frames.Add(BitmapFrame.Create(bitmap));
            using(var stream=File.Create(Path.Combine(Root,name+".png")))png.Save(stream);
        }
        static void Click(Window window,string id) {
            var button=(Button)window.FindName(id);
            button.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
        }
        [STAThread]
        static int Main(string[] args) {
            if(args[0]=="frames")return CheckFrames();
            var mode=Environment.GetEnvironmentVariable("HATCH_CASE");
            EventManager.RegisterClassHandler(typeof(Window),FrameworkElement.LoadedEvent,new RoutedEventHandler((sender,e)=>{
                var window=(Window)sender;
                window.ShowInTaskbar=false;
                window.Left=-12000;
                var timer=new DispatcherTimer {Interval=TimeSpan.FromMilliseconds(100)};
                int tick=0,finished=0;
                timer.Tick+=(s,ev)=>{
                    tick++;
                    if(tick==2){
                        Save(window,mode);
                        if(mode=="cancel"){window.Close();return;}
                        Click(window,"Secondary");
                        ((CheckBox)window.FindName("Shortcut")).IsChecked=mode=="fresh";
                        Save(window,mode+"-options");
                        Click(window,"Primary");
                    }
                    if(tick==9)Save(window,mode+"-progress");
                    if(((TextBlock)window.FindName("Heading")).Text=="Hatch is ready" && ++finished==26){
                        Save(window,mode+"-done");
                        Click(window,mode=="fresh"?"Primary":"Secondary");
                    }
                    if(tick>110)Environment.Exit(5);
                };
                timer.Start();
            }));
            int code=Setup.Main(args);
            File.WriteAllText(Path.Combine(Root,"result"),code.ToString());
            return code;
        }
    }
}
