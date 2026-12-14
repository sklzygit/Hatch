using System;
using System.IO;
using System.Reflection;
using System.Windows;
using System.Windows.Media;
using System.Xml;

namespace HatchSetup {
    // Draw the brand paths in their original 128-unit coordinate system.
    sealed class Bird : FrameworkElement {
        static readonly Brush Orange = Paint("#ff692f"), Cream = Paint("#fff6e7"), Ink = Paint("#211f1d");
        static Brush Paint(string hex) {
            var brush = (Brush)new BrushConverter().ConvertFromString(hex);
            brush.Freeze();
            return brush;
        }
        static Pen Line(Brush color, double width) {
            var pen = new Pen(color, width) {
                LineJoin = PenLineJoin.Round, StartLineCap = PenLineCap.Round, EndLineCap = PenLineCap.Round
            };
            pen.Freeze();
            return pen;
        }
        static readonly Pen Outline = Line(Cream, 5);
        readonly Geometry body, wing, patch, shell, beak, mouth, egg, lid;
        readonly PathGeometry seam;
        readonly Geometry chip = Geometry.Parse("M-4 -3 L4 -2 0 5Z");
        double progress, time, finish;
        public Bird() {
            Width = 208;
            Height = 168;
            var xml = new XmlDocument { XmlResolver = null };
            using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("mark.svg"))
                xml.Load(stream);
            var paths = xml.GetElementsByTagName("path");
            body = Geometry.Parse(paths[0].Attributes["d"].Value);
            patch = Geometry.Parse(paths[1].Attributes["d"].Value);
            wing = Geometry.Parse(paths[2].Attributes["d"].Value);
            var d = paths[3].Attributes["d"].Value;
            shell = Geometry.Parse(d);
            var edge = d.Substring(0, d.IndexOf('C'));
            seam = PathGeometry.CreateFromGeometry(Geometry.Parse(edge));
            egg = Geometry.Parse("M10 78 C12 48 34 12 55 12 C76 12 95 43 100 68 " + d.Substring(edge.Length));
            lid = Geometry.Parse(edge + " C95 43 76 12 55 12 C34 12 12 48 10 80Z");
            beak = Geometry.Parse(paths[4].Attributes["d"].Value);
            mouth = Geometry.Parse(paths[5].Attributes["d"].Value);
        }
        public void Frame(double fraction, double seconds, double sinceDone) {
            bool motion = SystemParameters.ClientAreaAnimation;
            progress = motion ? fraction : (fraction >= 1 ? 1 : 0);
            time = motion ? seconds : 0;
            finish = motion ? sinceDone : 1;
            InvalidateVisual();
        }
        static double Clamp(double x) { return Math.Max(0, Math.Min(1, x)); }
        static double Ease(double x) { x = Clamp(x); return x*x*(3-2*x); }
        static void Eye(DrawingContext dc, Brush b, double x, double y, double w, double h, double angle) {
            dc.PushTransform(new RotateTransform(angle, x, y));
            dc.DrawEllipse(b, null, new Point(x,y), w,h);
            dc.Pop();
        }
        protected override void OnRender(DrawingContext dc) {
            // Leave room on all sides for the lid, chips, overshoot and chirps.
            dc.PushTransform(new TranslateTransform(40, 33));
            double p = progress * 100;
            double open = Ease((p-59)/23);
            double wobble = p == 0 ? 3*Math.Sin(time*15)*Math.Sin(Math.PI*Clamp((time%3.7)/.85))
                                   : 4*Math.Sin(time*9)*(1-open);
            dc.PushTransform(new TranslateTransform(9*(1-Ease((p-65)/30)),0));
            dc.PushTransform(new RotateTransform(wobble,55,121));
            if (p < 59) {
                dc.DrawGeometry(Orange, Outline, egg);
                dc.PushOpacity(1-Ease((p-47)/12));
                dc.DrawGeometry(null, Line(Paint("#ffad79"),6), Geometry.Parse("M32 45 Q38 33 46 30"));
                dc.Pop();
                if (p > 24) {
                    Point end, tangent;
                    seam.GetPointAtFractionLength(Ease((p-24)/34),out end,out tangent);
                    dc.PushClip(new RectangleGeometry(new Rect(0,0,end.X+2.5,128)));
                    dc.DrawGeometry(null, Outline, seam);
                    dc.Pop();
                }
            } else {
                double jump = Clamp(finish/.41);
                double y = (66-42*Ease((p-60)/28)-6*Ease((p-88)/12))*(1-Ease(jump*2))
                           -6*Math.Pow(Math.Sin(Math.PI*jump),2);
                dc.PushClip(new RectangleGeometry(new Rect(-10,-20,150,116)));
                dc.PushTransform(new TranslateTransform(0,y));
                dc.DrawGeometry(Ink,Outline,body);
                dc.PushTransform(new TranslateTransform(-2,-1.5));
                Eye(dc,Cream,51,46,14.5,17,24);
                Eye(dc,Ink,57,41,6.8,9.5,-16);
                Eye(dc,Cream,59,37,2.3,3.3,-32);
                dc.Pop();
                dc.DrawGeometry(Cream,null,patch);
                dc.DrawGeometry(Ink,Line(Cream,4),wing);
                dc.PushTransform(new TranslateTransform(76,46));
                dc.PushTransform(new RotateTransform(-20));
                dc.DrawGeometry(Cream,null,beak);
                dc.DrawGeometry(Orange,null,mouth);
                dc.Pop(); dc.Pop(); dc.Pop(); dc.Pop();
                dc.DrawGeometry(Orange,Outline,shell);
                dc.PushOpacity(1-Ease((open-.4)/.53));
                dc.PushTransform(new TranslateTransform(-27*open,-20*open));
                dc.PushTransform(new RotateTransform(-36*open,10,80));
                dc.DrawGeometry(Orange,Outline,lid);
                dc.Pop(); dc.Pop(); dc.Pop();
                for(int i=0;i<3;i++) {
                    double t = Clamp((p-65-i*2)/22);
                    dc.PushOpacity(Math.Sin(Math.PI*t));
                    dc.PushTransform(new TranslateTransform(i==0?17-21*t:82+12*i+18*t,66-120*t*(1-t)+10*t));
                    dc.PushTransform(new RotateTransform(310*t));
                    dc.DrawGeometry(Orange,Line(Cream,2),chip);
                    dc.Pop(); dc.Pop(); dc.Pop();
                    double a = Ease((finish-.18-i*.094)/.195);
                    dc.PushOpacity(a);
                    dc.PushTransform(new TranslateTransform(76,46));
                    dc.PushTransform(new RotateTransform(-50+i*30));
                    var start = new Point(26+5*a,0);
                    dc.DrawLine(Line(Cream,11),start,new Point(39+5*a,0));
                    dc.DrawLine(Line(Orange,6),start,new Point(39+5*a,0));
                    dc.Pop(); dc.Pop(); dc.Pop();
                }
            }
            dc.Pop(); dc.Pop(); dc.Pop();
        }
    }
}
